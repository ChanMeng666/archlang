/** The train-only failures, reported earlier: the Windows pick, the read-only guards, whose line each hit is, a new guard on the open PRs, the long-test hint. */

import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as early from "../scripts/early-tests.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import Reporter from "../scripts/early-tests/reporter.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as fresh from "../scripts/new-guards.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { ALWAYS_GUARDS } from "../scripts/gate-select.mjs";
import { LONG_STRETCH_MS, longestStretch, noteTurn, startStretch, stretchHint } from "./helpers/event-loop.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FILES: string[] = early.trackedFiles(ROOT);
type Failure = { file: string; test: string; message: string; diff: string };
type Hit = { path?: string; line?: number; text: string };

const temps: string[] = [];
afterAll(() => {
  for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), "early-tests-test-"));
  temps.push(dir);
  return dir;
};
/** A repository at `dir`: `commit` writes files and returns the new SHA. */
function at(dir: string) {
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: dir, encoding: "utf8" }).trim();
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
/** What `make` builds, once; each call gets a copy of the folder. Windows starts a process slowly, git above all. */
function template<T extends { dir: string }>(make: () => T): () => T & ReturnType<typeof at> {
  let made: T | undefined;
  return () => {
    made ??= make();
    const dir = temp();
    cpSync(made.dir, dir, { recursive: true });
    return { ...made, ...at(dir) };
  };
}
/** A throwaway repository without a commit. */
const repo = template(() => {
  const r = at(temp());
  r.git("init", "-q", "-b", "main");
  const settings =
    "[core]\n\tautocrlf = false\n[commit]\n\tgpgsign = false\n[gc]\n\tauto = 0\n[maintenance]\n\tauto = false\n";
  appendFileSync(join(r.dir, ".git", "config"), settings);
  return r;
});

describe("the tests an ordinary PR runs on Windows", () => {
  // Every pick reads each file of its list. What it says of a changed test follows from that test and its helpers,
  // so the other thousand tests are left out here. The read-only guards below read every root test, by the same walk.
  const HELPERS = FILES.filter((f) => f.startsWith("test/helpers/"));
  const pick = (changed: string[], durations = {}, max?: number) =>
    early.windowsTests(ROOT, changed, [...HELPERS, ...changed], durations, max) as {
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
  }, 30_000);

  it("follows a script the test imports directly, as a generator that calls git", () => {
    expect(pick(["test/module-map.test.ts"]).picked).toEqual([
      { file: "test/module-map.test.ts", why: "starts a process via scripts/gen-module-map.ts" },
    ]);
  });

  it("stays within its seconds, cheapest first, and always runs one", () => {
    const [a, b, c] = ["test/dist-lock.test.ts", "test/merge-train.test.ts", "test/sync-main.test.ts"] as const;
    const secs = { [a]: 400, [b]: 500, [c]: 20 };
    expect(pick([a, b, c], secs)).toMatchObject({ picked: [{ file: c }], cut: [a, b] });
    expect(pick([a, b], secs)).toMatchObject({ picked: [{ file: a }], cut: [b] });
    expect(pick([a, b, c], secs, 1000).cut).toEqual([]);
  }, 30_000);
});

describe("the read-only guards", () => {
  // Read once for the cases below: the pass reads every test.
  const found = early.readOnlyGuards(ROOT, FILES) as { file: string; secs: number | null }[];
  const guards = found.map((g) => g.file);

  it("holds the two whose failure first showed on a train, and no test that is slow or compiles", () => {
    expect(guards).toContain("test/ci-proven.test.ts");
    expect(guards).toContain("test/no-argument-spread.test.ts");
    for (const slow of ["test/gate-select.test.ts", "test/merge-train.test.ts", "test/golden.test.ts"])
      expect(guards).not.toContain(slow);
  });

  it("holds every always-run guard, a package's too, and no untimed test that starts processes", () => {
    for (const g of ALWAYS_GUARDS as string[]) expect(guards).toContain(g);
    const r = repo();
    const text = 'import { execFileSync } from "node:child_process";\nreadFileSync(readdirSync("src")[0]);\n';
    r.commit({ "test/a.test.ts": text });
    const pick = (...a: unknown[]) => early.readOnlyGuards(r.dir, early.trackedFiles(r.dir), ...a);
    expect(pick({})).toEqual([]);
    expect(pick({ "test/a.test.ts": 2 })).toHaveLength(1);
    // A push that brings it runs it alone, timed or not.
    expect(pick({}, { untimed: true })).toHaveLength(1);
  }, 30_000);

  it("stays an early check: under a minute and a half of recorded seconds on one worker", () => {
    expect(found.reduce((s, g) => s + (g.secs ?? 1), 0)).toBeLessThan(90);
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
    const why = "vitest gave no result";
    expect(early.runGuards(ROOT, ["test/a.test.ts"], () => ({ why }))).toMatchObject({ ran: 0, why });
  });

  it("a file that did not load is not counted as run", () => {
    const run = () => ({ failures: [], unloaded: [{ file: "test/a.test.ts", message: "m" }] });
    expect(early.runGuards(ROOT, ["test/a.test.ts", "test/b.test.ts"], run)).toMatchObject({ ran: 1 });
    expect(early.runGuards(ROOT, ["test/a.test.ts"], run)).toMatchObject({ ran: 0, why: "none could load" });
  });

  it("a run is a pass only when every file reported and nothing else went wrong", () => {
    const list = ["test/a.test.ts", "test/b.test.ts"];
    const clean = { failures: [], unloaded: [], errors: [], seen: list };
    expect(early.verdictOf(clean, list, 0)).toEqual({ failures: [], unloaded: [] });
    expect(early.verdictOf(null, list, 1).why).toBe("vitest gave no result");
    expect(early.verdictOf({ ...clean, seen: [list[0]] }, list, 0).why).toBe("no result for test/b.test.ts");
    expect(early.verdictOf({ ...clean, errors: ["Worker exited"] }, list, 1).why).toContain("Worker exited");
    expect(early.verdictOf(clean, list, 1).why).toContain("exited 1");
    // A failure stands; if the second run takes it back, what else went wrong still counts.
    const failures = [failure("test/a.test.ts")];
    const first = early.verdictOf({ ...clean, failures, errors: ["Worker exited"] }, list, 1);
    expect(first.failures).toEqual(failures);
    let calls = 0;
    const run = () => (calls++ === 0 ? first : { failures: [], unloaded: [] });
    expect(early.runGuards(ROOT, list, run)).toMatchObject({ ran: 0, why: expect.stringContaining("Worker exited") });
  });

  it("in a real run, a failed beforeAll is a failure and an unhandled error is no pass", () => {
    const r = repo();
    symlinkSync(join(ROOT, "node_modules"), join(r.dir, "node_modules"), "junction");
    const head = 'import { beforeAll, describe, expect, it } from "vitest";\n';
    // The reporter is loaded from the temp folder, as this repository's own configuration allows.
    const allow = JSON.stringify([realpathSync.native(tmpdir()), realpathSync.native(ROOT)]);
    writeFileSync(join(r.dir, "vitest.config.mjs"), `export default { server: { fs: { allow: ${allow} } } };\n`);
    mkdirSync(join(r.dir, "test"));
    const put = (f: string, text: string) => writeFileSync(join(r.dir, "test", f), head + text);
    put("ok.test.ts", 'it("ok", () => expect(1).toBe(1));\n');
    put(
      "hook.test.ts",
      'describe("s", () => {\n  beforeAll(() => { throw new Error("scan broke"); });\n  it("t", () => {});\n});\n',
    );
    put("file.test.ts", 'beforeAll(() => { throw new Error("top broke"); });\nit("t", () => {});\n');
    put("stray.test.ts", 'it("t", () => { void Promise.reject(new Error("stray")); });\n');
    const run = (...files: string[]) =>
      early.runGuards(
        r.dir,
        files.map((f) => `test/${f}`),
      );
    try {
      expect(run("ok.test.ts")).toMatchObject({ ran: 1, failures: [] });
      const red = run("ok.test.ts", "hook.test.ts", "file.test.ts").failures as Failure[];
      expect(red.map((f) => `${f.file} ${f.test}: ${f.message}`).sort()).toEqual([
        "test/file.test.ts (a hook of the file): top broke",
        "test/hook.test.ts s > (a hook): scan broke",
      ]);
      expect(run("stray.test.ts")).toMatchObject({ ran: 0, why: expect.stringContaining("stray") });
    } finally {
      unlinkSync(join(r.dir, "node_modules"));
    }
  }, 90_000);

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
    const { hits }: { hits: Hit[] } = early.hitsOf(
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
    ).toEqual({
      hits: [
        { text: 'e2e: Build hosted MCP Worker": "env.X' },
        { path: ".github/workflows/ci.yml", line: 4, text: "Build hosted MCP Worker" },
      ],
      more: 0,
    });
  });

  it("keeps an entry without a line number, with the file it names", () => {
    const diff = '+ [\n+   "test/x.test.ts: sha256 — use the helper",\n+   "a.ts:2 f",\n+   "no path here",\n+ ]';
    const failure = { file: "test/g.test.ts", test: "t", message: "m", diff };
    expect(early.hitsOf(failure, ["test/x.test.ts", "src/a.ts"], () => "")).toEqual({
      hits: [
        { path: "test/x.test.ts", text: "test/x.test.ts: sha256 — use the helper" },
        { path: "src/a.ts", line: 2, text: "f" },
        { text: "no path here" },
      ],
      more: 0,
    });
  });

  it("reads both names in a case clash, including spaces, directories and extensionless files", () => {
    const files = ["a b/图", "A B/图", "Readme", "readme/x.md"];
    const paths = (message: string) =>
      early.hitsOf({ file: "guard", message }, files, () => "").hits.map((h: Hit) => h.path);
    expect(paths("a b/图: differs only by case from A B/图")).toEqual(["a b/图", "A B/图"]);
    expect(paths("readme/: differs only by case from Readme")).toEqual(["readme/", "Readme"]);
    expect(paths("README.md: see a b/图 and A B/图")).toEqual([undefined]);
  });

  it("is bounded: a line is cut before it is matched, and the hits are capped and counted", () => {
    const at = (diff: string) => ({ file: "test/g.test.ts", test: "t", message: "", diff });
    const long = early.hitsOf(at(`+ ${"w".repeat(200_000)}`), ["src/a.ts"], () => "");
    expect(long.hits).toHaveLength(1);
    expect(long.hits[0].text.length).toBeLessThanOrEqual(early.MAX_LINE_CHARS);
    const many = Array.from({ length: 5_000 }, (_, i) => `+ "a.ts:${i + 1} f",`).join("\n");
    const capped = early.hitsOf(at(many), ["src/a.ts"], () => "");
    expect(capped.hits).toHaveLength(early.MAX_HITS);
    expect(capped.more).toBe(5_000 - early.MAX_HITS);

    const almost = many.split("\n").slice(0, early.MAX_HITS - 1);
    const pair = at([...almost, '+ "a.ts: differs only by case from A.ts",'].join("\n"));
    const last = early.hitsOf(pair, ["src/a.ts", "src/A.ts"], () => "");
    expect(last.hits).toHaveLength(early.MAX_HITS);
    expect(last.more).toBe(1);
  });

  it("a case clash with main's path first still names the member that added the other spelling", () => {
    const r = repo();
    const file = "test/g.test.ts";
    const base = r.commit({ [file]: "guard\n", "src/a.ts": "same\n" });
    // Build the pair in the index alone so even a case-insensitive checkout can represent it.
    const blob = r.git("rev-parse", "HEAD:src/a.ts");
    r.git("-c", "core.ignorecase=false", "update-index", "--add", "--cacheinfo", `100644,${blob},src/A.ts`);
    r.git("commit", "-q", "-m", "other spelling");
    const members = [{ number: 4, pinned: r.git("rev-parse", "HEAD") }];
    const text = "src/a.ts: differs only by case from src/A.ts";
    const failure = { file, test: "paths", diff: `+ "${text}",`, message: "" };
    expect(early.guardFindings(r.dir, [failure], { base, members })).toEqual([
      {
        lines: [`${file} > paths (this guard: main's)`, `  main  src/a.ts  ${text}`, `  #4  src/A.ts  ${text}`],
        mains: false,
      },
    ]);
  }, 30_000);

  it("credits a directory spelling to its creator, not edits or new files underneath either spelling", () => {
    const r = repo();
    const file = "test/g.test.ts";
    const base = r.commit({ [file]: "guard\n", "docs/a.md": "start\n", README: "start\n" });
    const edit = r.commit({ "docs/a.md": "edit\n", "docs/b.md": "more\n", README: "edit\n" });
    // Keep the colliding names in the index alone, including a file versus a directory.
    const blob = r.git("rev-parse", "HEAD:docs/a.md");
    const add = (name: string) =>
      r.git("-c", "core.ignorecase=false", "update-index", "--add", "--cacheinfo", `100644,${blob},${name}`);
    add("Docs/new.md");
    add("readme/page.md");
    r.git("commit", "-q", "-m", "other spellings");
    const creator = r.git("rev-parse", "HEAD");
    add("Docs/extra.md");
    r.git("commit", "-q", "-m", "later addition");
    const later = { number: 3, pinned: r.git("rev-parse", "HEAD") };
    const members = [later, { number: 2, pinned: creator }, { number: 1, pinned: edit }];
    const dir = "docs/: differs only by case from Docs/";
    const mixed = "readme/: differs only by case from README";
    const clash = { file, test: "paths", message: `${dir}\n${mixed}`, diff: "" };
    const ordinary = { ...clash, message: "docs/a.md: bad" };
    const [pair, other] = early.guardFindings(r.dir, [clash, ordinary], { base, members });
    expect(pair).toEqual({
      lines: [
        `${file} > paths (this guard: main's)`,
        `  main  docs/  ${dir}`,
        `  #2  Docs/  ${dir}`,
        `  #2  readme/  ${mixed}`,
        `  main  README  ${mixed}`,
      ],
      mains: false,
    });
    expect(other.lines[1]).toBe("  #1  docs/a.md  docs/a.md: bad");
    expect(early.guardFindings(r.dir, [clash], { base: creator, members: [later] })[0].mains).toBe(true);
  }, 30_000);

  it("of two stacked PRs, names the one that brought the commit, whatever their order", () => {
    const t = train();
    // Stacked: #4 was built on #1 and holds its commits; #1's commit is #1's in either order.
    t.git("checkout", "-q", "-b", "pr4", t.members[0]?.pinned as string);
    const four = { number: 4, pinned: t.commit({ "src/p4.ts": "x\n" }) };
    for (const members of [
      [four, t.members[0]],
      [t.members[0], four],
    ]) {
      expect(early.ownerOf(t.git, t.members[0]?.pinned, { base: t.base, members })).toBe("#1");
      expect(early.ownerOf(t.git, four.pinned, { base: t.base, members })).toBe("#4");
    }
  }, 30_000);

  /** `main` with one line, then two members that each add a file and one that changes the guard, merged in turn. */
  const train = template(() => {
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
  });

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
  }, 30_000);

  it("names the member of an entry that has a path and no line, and tells a failure that is main's alone", () => {
    const t = train();
    const at = (diff: string, file = "test/g.test.ts") => ({ file, test: "scan", message: "m", diff });
    const entry = at('+ "src/p1.ts: sha256 — use the helper"');
    expect(early.guardReport(t.dir, [entry], t)[1]).toBe("  #1  src/p1.ts  src/p1.ts: sha256 — use the helper");
    const mains = (f: unknown) => early.guardFindings(t.dir, [f], t)[0].mains;
    expect(mains(at('+ "m.ts:1 c"', "src/m.ts"))).toBe(true);
    // Changed guard, a member's line, or nothing to go by: not main's alone.
    for (const f of [at('+ "m.ts:1 c"'), at('+ "p1.ts:2 a"', "src/m.ts"), at("", "src/m.ts")])
      expect(mains(f)).toBe(false);
  }, 30_000);

  it("without a line to name, gives the message and who changed what the guard reads", () => {
    const t = train();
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
  }, 30_000);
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
  }, 30_000);

  it("judges each PR merged with main: a conflicting file is main's and named, the PR's lines are its own", () => {
    const r = repo();
    const base = r.commit({ "src/a.ts": "a\n", "CHANGELOG.md": "x\n" });
    r.git("checkout", "-q", "-b", "p");
    const pr = r.commit({ "src/b.ts": "bad\n", "CHANGELOG.md": "theirs\n" });
    r.git("checkout", "-q", "-b", "clean", base);
    const clean = r.commit({ "src/c.ts": "fine\n" });
    const partial = r.commit({ "CHANGELOG.md": "conflict only\n" });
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
      { number: 10, sha: partial },
    ];
    const log: string[] = [];
    const rows = fresh.scan(r.dir, { sha, guards: ["test/g.test.ts"], prs, run, log: (s: string) => log.push(s) });
    expect(rows[0]).toEqual({
      number: 7,
      head: pr,
      conflicts: ["CHANGELOG.md"],
      report: ["test/g.test.ts > scan (this guard: main's)", "  #7  src/b.ts:1  f"],
    });
    expect(rows[1]).toEqual({ number: 8, head: clean, conflicts: [], report: [] });
    // One PR that cannot be read stops no other.
    expect(rows[2]).toMatchObject({ number: 9, error: expect.any(String) });
    expect(rows[3]).toEqual({ number: 10, head: partial, conflicts: ["CHANGELOG.md"], report: [] });
    expect(log[1]).toBe("#8: passes");
    expect(log[3]).toBe("#10: no hits outside conflicting files");
    expect(seen).toEqual(["ours\na2\n", "ours\na2\n", "ours\na2\n"]);
    // No worktree, branch or index change stays behind.
    expect(r.git("worktree", "list").split("\n")).toHaveLength(1);
    expect(r.git("status", "--porcelain")).toBe("");
  }, 30_000);

  it("scans this repository's PRs into main only: no fork, no other base, no train", () => {
    const pr = (number: number, ref: string, full_name = "o/r", base = "main") => ({
      number,
      base: { ref: base },
      head: { ref, repo: { full_name } },
    });
    const all = [pr(1, "a"), pr(2, "a", "fork/r"), pr(3, "a", "o/r", "other"), pr(4, "train/1"), { number: 5 }];
    expect(fresh.scannable(all, "o/r").map((p: { number: number }) => p.number)).toEqual([1]);
  });

  it("a guard that did not load gave no verdict on a PR", () => {
    const r = repo();
    const sha = r.commit({ "src/a.ts": "a\n" });
    const run = () => ({ ran: 1, failures: [], unloaded: [{ file: "test/g.test.ts", message: "m" }] });
    const [row] = fresh.scan(r.dir, { sha, guards: ["test/g.test.ts"], prs: [{ number: 7, sha }], run });
    expect(row).toEqual({ number: 7, head: sha, error: "could not judge: test/g.test.ts did not load" });
  }, 30_000);

  const S = "a".repeat(40);
  const H = "b".repeat(40);
  const results = (rows: unknown[]) => ({ sha: S, guards: ["test/g.test.ts"], rows });

  const mine = (id: number, guards: string[]) => ({
    id,
    user: { type: "Bot" },
    body: fresh.commentBody({ number: 1, head: H, conflicts: [], report: ["x"] }, { sha: S, guards }),
  });
  const quoted = { id: 4, user: { type: "User" }, body: `${fresh.MARKER}\nquoted` };
  const writes = (calls: string[]) => calls.filter((c) => !c.startsWith("GET"));
  /** The REST calls over each PR's comments; `prs` overrides what a PR reads as (null: refused). */
  const github = (comments: Record<number, unknown[]>, prs: Record<number, object | null> = {}) => {
    const calls: string[] = [];
    const bodies: string[] = [];
    const api = async (method: string, path: string, body?: { body: string }) => {
      calls.push(`${method} ${path}`);
      if (body) bodies.push(body.body);
      const pr = /\/pulls\/(\d+)$/.exec(path)?.[1];
      if (pr === undefined) return comments[Number(/\/issues\/(\d+)\//.exec(path)?.[1])] ?? [];
      if (prs[Number(pr)] === null) throw new Error("HTTP 403");
      return { state: "open", head: { sha: H }, ...prs[Number(pr)] };
    };
    return { calls, bodies, api };
  };

  it("comments only on a PR with a hit, edits its own comment, and leaves a person's alone", async () => {
    const { calls, api } = github({ 7: [quoted, mine(5, ["test/other.test.ts"])], 8: [quoted] });
    const rows = [
      { number: 7, head: H, report: ["x"] },
      { number: 8, head: H, report: ["x"] },
      { number: 9, head: H, report: [] },
      { number: 10, head: H, error: "e" },
      { number: "11/../1", head: H, report: ["x"] },
    ];
    expect(await fresh.post(api, "o/r", results(rows))).toEqual({ done: [7, 8], failed: [] });
    expect(writes(calls)).toEqual(["PATCH /repos/o/r/issues/comments/5", "POST /repos/o/r/issues/8/comments"]);
  });

  it("a PR whose named guards pass again gets its comment edited; one named guard not run again leaves it", async () => {
    const { calls, api, bodies } = github({
      7: [mine(5, ["test/g.test.ts"])],
      8: [mine(6, ["test/g.test.ts", "test/other.test.ts"])],
    });
    const rows = [7, 8].map((number) => ({ number, head: H, report: [] }));
    expect((await fresh.post(api, "o/r", results(rows))).done).toEqual([7]);
    expect(writes(calls)).toEqual(["PATCH /repos/o/r/issues/comments/5"]);
    expect(bodies[0]).toContain("pass on this PR");
  });

  it("conflicts block an all-clear but keep hits on other files, even after a passing comment", async () => {
    const old = mine(5, ["test/g.test.ts"]);
    const pass = { ...old, id: 6, body: fresh.passBody({ head: H }, results([])) };
    const { calls, api, bodies } = github({ 7: [old], 8: [pass], 9: [{ ...old, id: 7 }], 10: [quoted] });
    const row = { head: H, conflicts: ["src/conflict.ts", "CHANGELOG.md"] };
    const rows = [
      { ...row, number: 7, report: [] },
      ...[8, 9, 10].map((number) => ({ ...row, number, report: ["src/b.ts:1 new hit"] })),
    ];
    expect(await fresh.post(api, "o/r", results(rows))).toEqual({ done: [8, 9, 10], failed: [] });
    expect(writes(calls)).toEqual([
      "PATCH /repos/o/r/issues/comments/6",
      "PATCH /repos/o/r/issues/comments/7",
      "POST /repos/o/r/issues/10/comments",
    ]);
    expect(bodies).toHaveLength(3);
    for (const body of bodies) {
      expect(body).toContain("src/b.ts:1 new hit");
      expect(body).toContain("Not judged, as they conflict with `main`: `src/conflict.ts`, `CHANGELOG.md`.");
      expect(body).not.toContain("pass on this PR");
    }
  });

  it("checks what the scan hands over: names, commits, and that the PR is open at the judged head", async () => {
    const { calls, api } = github({ 8: [] }, { 7: { state: "closed" }, 9: { head: { sha: S } } });
    const row = (number: number, more = {}) => ({ number, head: H, report: ["x"], ...more });
    const bad = [row(7), row(9), row(8, { head: "h` @x" }), row(8, { conflicts: Array(5000).fill("`x\n@a") })];
    expect(await fresh.post(api, "o/r", results(bad))).toEqual({ done: [8], failed: [] });
    expect(writes(calls)).toHaveLength(1);
    for (const wrong of [{ sha: "s" }, { guards: ["test/x` @a"] }, { guards: "test/g.test.ts" }])
      await expect(fresh.post(api, "o/r", { ...results([row(8)]), ...wrong })).rejects.toThrow(/name no commit/);
  });

  it("one refused comment drops no later one", async () => {
    const { api } = github({ 8: [] }, { 7: null });
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const rows = [7, 8].map((number) => ({ number, head: H, report: ["x"] }));
    try {
      expect(await fresh.post(api, "o/r", results(rows))).toEqual({ done: [8], failed: [7] });
    } finally {
      said.mockRestore();
    }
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
    // Unpacked over the checkout, the first job's files could replace the script that holds the token.
    expect(comment).toMatch(/name: new-guards\n +path: \$\{\{ runner\.temp \}\}\/new-guards\n/);
    expect(comment).toContain('post "$RUNNER_TEMP/new-guards/new-guards.json"');
    expect(comment).not.toMatch(/npm ci|vitest|new-guards\.mjs scan|contents: write/);
  });
});

describe("the hint, where it runs: the hooks of test/setup/yield-between-tests.ts", () => {
  const said: string[] = [];
  beforeAll(() => {
    const github = process.env.GITHUB_ACTIONS;
    const spies = (["warn", "log"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void said.push(`${k} ${a.join(" ")}`)),
    );
    // Simulate a hint already captured on a slow runner.
    console.warn(stretchHint("test/earlier.test.ts", "earlier", LONG_STRETCH_MS));
    return () => {
      for (const s of spies) s.mockRestore();
      if (github === undefined) delete process.env.GITHUB_ACTIONS;
      else process.env.GITHUB_ACTIONS = github;
    };
  });

  it("holds the loop", () => {
    said.length = 0;
    process.env.GITHUB_ACTIONS = "true";
    startStretch(-1e9); // long before this process began
  });

  it("warned after that test, on the run's page too, and not after this quick one", () => {
    expect(said).toHaveLength(2);
    expect(said[0]).toMatch(/^warn test\/early-tests\.test\.ts > .*holds the loop.*\d\.\d s/);
    expect(said[1]).toMatch(/^log ::warning file=test\/early-tests\.test\.ts,title=Long synchronous test::/);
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
