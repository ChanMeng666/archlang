/**
 * `scripts/gate-select.mjs`: what `check:quick` selects beyond the import graph, and how it caps it. The
 * real-tree cases pin the scanners that CI has failed on (`no-cli-spawn`, `lint-provenance`,
 * `no-replace-chain-escapers`) staying selected; the temp-tree cases pin the caps.
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { noteReading, stamp } from "../scripts/dist-fresh.mjs";
import {
  ALWAYS_GUARDS,
  ALWAYS_MAX_SECS,
  alwaysGuards,
  assetNote,
  BUDGET_PICKS,
  BUDGET_SCALES,
  budgetMisses,
  CALLERS_MAX,
  chargedTable,
  composesFixText,
  corpusPins,
  DOCS_FLAGS,
  docsFlagsReads,
  driftWanted,
  fingerprintPaths,
  FIX_TEXTS,
  FOLDER_SECS,
  folderTests,
  generatedArtifacts,
  gitleaksExcluded,
  guardImports,
  HAND_SECS,
  digestTableNote,
  handTests,
  HELD_PRICES,
  LINE_SECS,
  lineTests,
  listedTrees,
  medianSecs,
  linkedModules,
  missingBuild,
  NAMED_MAX_SECS,
  namedTests,
  OPAQUE_GUARD,
  OWN_SECS,
  pinsDigest,
  pins3d,
  PINS_3D_SECS,
  PIN_SECS,
  PIN_SURFACES,
  planTests,
  playgroundNodeMissing,
  measuredPrice,
  nodeMeets,
  readDurations,
  SAMPLE_SECS,
  scannedTrees,
  scanningGuards,
  stemRank,
  STRUCTURE_SECS,
  structureTests,
  SUBJECT_MAX,
  TEXT_GUARDS,
  TREE_FREE_SECS,
  TREE_MAX_FILES,
  TREE_MAX_SECS,
  textGuards,
  textGuardTrigger,
  treeGuards,
  UNKNOWN_SECS,
  unseenFiles,
  WAKE_RULES,
  WALK_OR_DIMENSION,
  wokenTests,
  wrongTools,
  // @ts-expect-error — a zero-dep .mjs script with no type declarations.
} from "../scripts/gate-select.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { gitPaths, nearestTests, selectionInputs } from "../scripts/nearest-tests.mjs";
import { digestFiles, EXCLUDED, readTree } from "../scripts/digest-preview/select.js";
import { EXTS as SURFACE_EXTS } from "../scripts/gen-surface.js";
import { INDEX_PATHSPECS } from "../scripts/gen-test-index.js";
import { sha256 } from "./helpers/digest.js";
import { configure, gitTemplate } from "./helpers/git-template.js";
import { withTmpDir } from "./helpers/tmp.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// Only the real checkout is immutable across cases. Temporary trees get fresh selections after edits.
let files: string[];
let inputs: ReturnType<typeof selectionInputs>;
beforeAll(() => {
  files = gitPaths(ROOT, "ls-files", "-z", "--cached", "--others", "--exclude-standard");
  inputs = selectionInputs(ROOT, files);
});
const nearest = (changed: string[]) => nearestTests(ROOT, changed, [], inputs);
const realTreeGuards = (changed: string[], maxFiles?: number, maxSecs?: number) =>
  treeGuards(ROOT, changed, files, maxFiles, maxSecs, undefined, inputs) as Pick[];
type Pick = { file: string; secs?: number; why?: string; rule?: string };
const files_ = (l: Pick[]): string[] => l.map((g) => g.file);
const integrationFiles = {
  api: "test/hostile-inputs-api-1.test.ts",
  reader: "test/reader-text.test.ts",
  author: "test/dataset-model-authoring.test.ts",
  corpus: "test/equivariance-corpus.test.ts",
  law: "test/room-clear-byte-identity.test.ts",
};

describe("driftWanted", () => {
  let artifacts: Set<string>;
  beforeAll(() => {
    artifacts = generatedArtifacts(ROOT);
  });

  it("runs for any change outside a test folder", () => {
    expect(driftWanted(["src/lint.ts"], artifacts)).toBe(true);
    expect(driftWanted(["docs/analysis.md"], artifacts)).toBe(true);
    expect(driftWanted(["test/fixtures/a.arch", "scripts/gen-doors.ts"], artifacts)).toBe(true);
  });

  it("runs for code under a test folder: gen:test-index and gen:surface read it (gen:module-map does not)", () => {
    // A test added, edited (`changed`), removed (`gone`) or renamed (both) moves test/INDEX.md, or public-surface.md's consumers.
    expect(driftWanted(["test/a.test.ts"], artifacts)).toBe(true);
    expect(driftWanted(["test/a.test.ts", "packages/mcp/test/b.test.ts"], artifacts)).toBe(true);
    expect(driftWanted(["test/helpers/corpus.ts"], artifacts)).toBe(true);
    // Every file kind gen:test-index lists under test/ ...
    const indexed = (INDEX_PATHSPECS as readonly string[]).filter((s) => s.startsWith(":(glob)test/"));
    expect(indexed.length).toBeGreaterThan(0);
    for (const spec of indexed) {
      const ext = spec.slice(spec.lastIndexOf("."));
      expect(driftWanted([`test/deep/x${ext}`], artifacts), `${spec}: gen:test-index reads it`).toBe(true);
    }
    // ... and every file kind gen:surface's consumer scan reads, in any test folder.
    for (const ext of SURFACE_EXTS as ReadonlySet<string>) {
      expect(driftWanted([`packages/mcp/test/x${ext}`], artifacts), `${ext}: gen:surface reads it`).toBe(true);
    }
  });

  it("tracks the workspace seam allowlist and skips CommonJS files no generator reads", () => {
    expect(driftWanted(["test/workspace-seams.allow.ts"], artifacts)).toBe(true);
    expect(driftWanted(["test/x.cts"], artifacts)).toBe(false);
    expect(driftWanted(["packages/mcp/test/x.cjs"], artifacts)).toBe(false);
  });

  it("runs for a generated file under a test folder (the hook's table of GENERATORS)", () => {
    // test/local-gate-hook.test.ts holds that table to GENERATORS.
    expect(artifacts.size).toBeGreaterThan(20);
    expect(driftWanted(["test/INDEX.md"], artifacts)).toBe(true);
    expect(driftWanted(["test/INDEX.md"]), "without the table it is a plain test-folder file").toBe(false);
  });

  it("skips a change set of test-folder files no generator reads or writes", () => {
    expect(driftWanted(["test/fixtures/a.arch", "test/__snapshots__/x.test.ts.snap"], artifacts)).toBe(false);
    expect(driftWanted(["test/.durations.json", "packages/mcp/test/fixtures/b.json"], artifacts)).toBe(false);
  });
});

describe("missingBuild", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "missing-build-"));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("names each exported type entry that is not on disk, once", () => {
    const exports = {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./link": { types: "./dist/link.d.ts" },
      "./again": { types: "./dist/index.d.ts" },
      "./package.json": "./package.json",
    };
    writeFileSync(join(dir, "package.json"), JSON.stringify({ exports }));
    expect(missingBuild(dir)).toEqual(["./dist/index.d.ts", "./dist/link.d.ts"]);
    mkdirSync(join(dir, "dist"));
    writeFileSync(join(dir, "dist", "link.d.ts"), "");
    expect(missingBuild(dir)).toEqual(["./dist/index.d.ts"]);
    writeFileSync(join(dir, "dist", "index.d.ts"), "");
    expect(missingBuild(dir)).toEqual([]);
  });

  it("reads the repository's own exports, every type entry under dist/", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      exports: Record<string, { types?: string }>;
    };
    const types = Object.values(pkg.exports).map((e) => e.types);
    expect(types.length).toBeGreaterThan(0);
    for (const t of types) expect(t).toMatch(/^\.\/dist\//);
    const bare = mkdtempSync(join(dir, "bare-"));
    writeFileSync(join(bare, "package.json"), JSON.stringify(pkg));
    expect(missingBuild(bare)).toEqual([...new Set(types)]);
  });

  it("is empty when the manifest cannot be read", () => {
    expect(missingBuild(join(dir, "nowhere"))).toEqual([]);
  });
});

/** Copies the gate and every script it loads into `dir`, so it runs over that repository. */
function copyGate(dir: string): void {
  for (const f of [
    "scripts/check-quick.mjs",
    "scripts/biome-steps.mjs",
    "scripts/byte-caps.mjs",
    "scripts/digest-rows.mjs",
    "scripts/dist-fresh.mjs",
    "scripts/dist-lock.mjs",
    "scripts/gate-select.mjs",
    "scripts/import-closure.mjs",
    "scripts/nearest-tests.mjs",
    "scripts/slow-tests-reporter.mjs",
    "scripts/workspaces.mjs",
    ".claude/hooks/local-gate.mjs",
    ...ALWAYS_GUARDS,
  ]) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    copyFileSync(join(ROOT, f), join(dir, f));
  }
}
const gitIn =
  (dir: string) =>
  (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], {
      cwd: dir,
      stdio: "pipe",
    });

// The common gate fixture starts on mine. Install the tools after copying, as they log to absolute paths.
const copyBranch = gitTemplate((dir) => {
  copyGate(dir);
  writeFileSync(join(dir, "package.json"), `{ "workspaces": [] }\n`);
  const git = gitIn(dir);
  git("init", "-q", "--template=", "-b", "main");
  // Keep background maintenance from racing the copy of .git/objects.
  configure(dir, "gate-select");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("switch", "-q", "-c", "mine");
});

type SlowRow = { file: string; test: string; ms: number; limit?: number };
/**
 * Stand-ins for `npx` and `npm` in the repository `dir`: each logs its call and exits as `fails` says, 0 by default. A
 * gate run in a temporary repository that gets as far as a step needs them: with no `node_modules` there, the real
 * `npx` installs whatever package has the tool's name from the registry.
 */
function standIns(dir: string, fails: Record<string, number> = {}, slow: SlowRow[] | null = []) {
  const bin = join(dir, ".git", "bin");
  mkdirSync(bin);
  const log = join(dir, ".git", "calls.log");
  writeFileSync(
    join(bin, "tool.mjs"),
    `import { appendFileSync, writeFileSync } from "node:fs";\nconst args = process.argv.slice(2).join(" ");\n` +
      `appendFileSync(${JSON.stringify(log)}, args + "\\n");\n` +
      // vitest's own report, as `--only` reads it back.
      `const at = (k) => process.argv.filter((a) => a.startsWith(k)).map((a) => a.slice(k.length).replaceAll('"', ""));\n` +
      `const [report] = at("--outputFile.json=");\n` +
      `if (report) writeFileSync(report, JSON.stringify({ testResults: at("test/").map((f) => ({ name: process.cwd() + "/test/" + f })) }));\n` +
      // What the gate's own reporter leaves (scripts/slow-tests-reporter.mjs).
      `const slowOut = process.env.SLOW_TESTS_OUT;\n` +
      `if (slowOut) writeFileSync(slowOut + ".started", "");\n` +
      `if (slowOut && ${slow !== null}) writeFileSync(slowOut, ${JSON.stringify(JSON.stringify(slow))});\n` +
      `for (const [k, v] of Object.entries(${JSON.stringify(fails)})) if (args.includes(k)) process.exit(v);\n`,
  );
  for (const t of ["npx", "npm"]) {
    writeFileSync(join(bin, t), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, "tool.mjs")}" ${t} "$@"\n`, {
      mode: 0o755,
    });
    writeFileSync(join(bin, `${t}.cmd`), `@"${process.execPath}" "${join(bin, "tool.mjs")}" ${t} %*\r\n`);
  }
  const path = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  const env: NodeJS.ProcessEnv = { ...process.env, [path]: `${bin}${delimiter}${process.env[path]}` };
  return { env, calls: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []) };
}

describe("check-quick.mjs refuses to run inside an uncommitted merge", () => {
  const write = (dir: string, f: string) => {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), `it("x", () => 1);\n`);
  };
  const copyMine = gitTemplate((dir) => {
    copyBranch(dir);
    const git = gitIn(dir);
    write(dir, "test/z-mine.test.ts");
    git("add", "-A");
    git("commit", "-q", "-m", "mine");
  });

  it.each(["merge", "squash", "missing guards"])(
    "protects the branch's test plan during %s",
    (mode) => {
      const dir = mkdtempSync(join(tmpdir(), "check-quick-merge-"));
      try {
        copyMine(dir);
        const git = gitIn(dir);
        const list = () =>
          spawnSync(
            process.execPath,
            [join(dir, "scripts", "check-quick.mjs"), "--base", "main", "--max", "3", "--list"],
            {
              cwd: dir,
              encoding: "utf8",
            },
          );
        expect(list().stdout).toContain("test/z-mine.test.ts");
        git("switch", "-q", "main");
        for (let i = 0; i < 5; i++) write(dir, `test/a-main-${i}.test.ts`);
        git("add", "-A");
        git("commit", "-q", "-m", "main moves on");
        git("switch", "-q", "mine");
        if (mode === "squash") {
          git("merge", "-q", "--squash", "main");
          const squashed = list();
          expect(squashed.status, squashed.stdout).toBe(2);
          expect(squashed.stderr).toContain("SQUASH_MSG");
          expect(squashed.stderr).not.toContain("git merge --abort");
          expect(squashed.stderr).toContain("`git commit`");
          expect(squashed.stderr).toContain("git rev-parse --git-path SQUASH_MSG");
          git("reset", "-q", "--merge", "HEAD");
          expect(list().stdout).toContain("test/z-mine.test.ts");
          return;
        }
        if (mode === "missing guards") {
          // An unstaged deletion remains in ls-files. A staged rename disappears from it.
          const missing = ALWAYS_GUARDS[0];
          const renamed = ALWAYS_GUARDS[1];
          rmSync(join(dir, missing));
          git("mv", renamed, "test/new-name.test.ts");
          const stopped = list();
          expect(stopped.status).toBe(2);
          expect(stopped.stderr).toContain(missing);
          expect(stopped.stderr).toContain(renamed);
          expect(stopped.stdout).toBe("check:quick EXIT=2\n");
          return;
        }
        git("merge", "-q", "--no-ff", "--no-commit", "main");

        const during = list();
        expect(during.status, during.stdout).toBe(2);
        expect(during.stderr).toMatch(/a merge is in progress.*commit it.*git merge --abort/s);
        expect(during.stderr).toContain("npm run sync:main -- --continue");
        expect(during.stdout).toBe("check:quick EXIT=2\n");

        git("commit", "-q", "-m", "merge main");
        const after = list();
        expect(after.status, after.stderr).toBe(0);
        expect(after.stdout).toContain("test/z-mine.test.ts");
        expect(after.stdout).not.toContain("a-main-");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    30_000,
  );
});

describe("check-quick.mjs ends every run with `check:quick EXIT=<code>`", () => {
  const run = (args: string[]) => {
    try {
      const stdout = execFileSync(process.execPath, [join(ROOT, "scripts", "check-quick.mjs"), ...args], {
        cwd: ROOT,
        encoding: "utf8",
        stdio: "pipe",
      });
      return { status: 0, stdout };
    } catch (e) {
      const err = e as { status: number; stdout: string };
      return { status: err.status, stdout: err.stdout };
    }
  };
  const lastLine = (s: string) => s.trimEnd().split("\n").pop();

  it("on an early failure (no merge base)", () => {
    const r = run(["--base", "no-such-ref-for-the-exit-line"]);
    expect(r.status).toBe(2);
    expect(lastLine(r.stdout)).toBe("check:quick EXIT=2");
  }, 30_000);

  it("after a thrown error's trace (a copy in a repository with no package.json)", () => {
    const dir = mkdtempSync(join(tmpdir(), "check-quick-crash-"));
    try {
      copyGate(dir);
      const git = gitIn(dir);
      git("init", "-q");
      git("commit", "-q", "--allow-empty", "-m", "x");
      // Both streams into one file, so the order of the trace and the EXIT line is the order they were written.
      const log = join(dir, "out.log");
      const fd = openSync(log, "w");
      const r = spawnSync(process.execPath, [join(dir, "scripts", "check-quick.mjs"), "--base", "HEAD"], {
        cwd: dir,
        stdio: ["ignore", fd, fd],
      });
      closeSync(fd);
      const lines = readFileSync(log, "utf8").trimEnd().split(/\r?\n/);
      expect(r.status).toBe(1);
      expect(lines.at(-1)).toBe("check:quick EXIT=1");
      expect(lines.slice(0, -1).join("\n"), "the trace comes first").toMatch(/ENOENT[^\n]*package\.json/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("on success (nothing changed against HEAD, or only the plan printed)", () => {
    const r = run(["--base", "HEAD", "--list", "--no-tests", "--no-drift"]);
    expect(r.status).toBe(0);
    expect(lastLine(r.stdout)).toBe("check:quick EXIT=0");
  }, 30_000);
});

describe("check-quick.mjs refuses in a second what used to fail after minutes (RM9.512, RM9.343)", () => {
  /** A repository with the gate in it, one commit on `main` and a branch `mine`; `run` takes the first `--base`. */
  const repo = () => {
    const dir = mkdtempSync(join(tmpdir(), "check-quick-early-"));
    copyBranch(dir);
    const git = gitIn(dir);
    const write = (f: string, text: string) => {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    };
    const { env, calls } = standIns(dir);
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [join(dir, "scripts", "check-quick.mjs"), ...args, "--base", "main"], {
        cwd: dir,
        encoding: "utf8",
        env,
      });
    return { dir, git, write, run, calls };
  };

  it("refuses a staged page over its cap and names the separate untracked file in the same run", () => {
    const { dir, git, write, run } = repo();
    try {
      const page = "docs/agents/commands.md";
      write(page, "x".repeat(20_001));
      git("add", page);
      write("test/fixtures/new.txt", "new");
      const r = run();
      expect(r.status, r.stdout).toBe(2);
      expect(r.stdout).toContain(`${page}: 20,001 of 20,000 bytes, 1 OVER`);
      expect(r.stderr).toContain("over a size cap");
      expect(r.stderr).toContain("git add test/fixtures/new.txt");
      expect(r.stdout).not.toContain("▶");
      expect(r.stdout.trimEnd()).toMatch(/check:quick EXIT=2$/);

      git("add", "test/fixtures/new.txt");
      const alone = run("--no-drift", "--no-tests");
      expect(alone.status, alone.stdout).toBe(2);
      expect(alone.stderr).toContain("over a size cap");
      expect(alone.stderr).not.toContain("git add");
      write(page, "x".repeat(20_000));
      const fixed = run("--no-drift", "--no-tests");
      expect(fixed.status, fixed.stdout + fixed.stderr).toBe(0);
      expect(fixed.stderr).not.toContain("over a size cap");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("preserves a refusal if a later preflight check throws", () => {
    const { dir, write, run } = repo();
    try {
      write("docs/agents/commands.md", "x".repeat(20_001));
      write("package.json", JSON.stringify({ workspaces: ["pkgs/**"] }));
      const r = run();
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toContain("unsupported workspaces glob");
      expect(r.stderr.match(/over a size cap/g)).toHaveLength(1);
      expect(r.stdout).not.toContain("▶");
      expect(r.stdout.trimEnd()).toMatch(/check:quick EXIT=2$/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("reports independent preflight failures together before starting any step", () => {
    const { dir, write, run } = repo();
    try {
      write("package.json", JSON.stringify({ exports: { ".": { types: "./dist/core.d.ts" } } }));
      write("package-lock.json", JSON.stringify({ packages: { "node_modules/vitest": { version: "0" } } }));
      write("scripts/new.mjs", "export const x = 1;");
      write(".git/archlang-dist.lock", JSON.stringify({ name: "docs:build", pid: process.pid, since: Date.now() }));
      const r = run();
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toContain("git add");
      expect(r.stderr).toContain("scripts/new.mjs");
      expect(r.stderr).toContain("package-lock.json pins 0");
      expect(r.stderr).toContain("./dist/core.d.ts is missing");
      expect(r.stderr).toContain(`docs:build (process ${process.pid}`);
      expect(r.stdout).toBe("check:quick EXIT=2\n");
      expect(run("--list").status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("a new file outside git's index: names the command, for a fixture no generator reads too", () => {
    const { dir, git, write, run } = repo();
    try {
      write("src/new.ts", "export const x = 1;\n");
      const r = run();
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toContain("git add src/new.ts");
      expect(r.stderr).toContain("npm run gen:all");
      expect(r.stdout).not.toContain("▶");
      expect(run("--list").status).toBe(0);
      git("add", "-A");
      git("commit", "-q", "-m", "new");
      // Green here, ENOENT in CI. Drift is not due for a fixture alone.
      write("test/fixtures/foo.arch", "x\n");
      const f = run("--base", "HEAD");
      expect(f.status, f.stdout).toBe(2);
      expect(f.stdout).not.toContain("check:drift");
      expect(f.stderr).toContain("git add test/fixtures/foo.arch`. ");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(unseenFiles([".claude/worktrees/x/src/a.ts", "node_modules", "packages/mcp/node_modules"])).toEqual([]);
    const seen = ["test/fixtures/foo.arch", "test/a.test.ts", "docs/a.md"];
    expect(unseenFiles(seen)).toEqual(seen);
  }, 30_000);

  it("names an added digest row the nightly secret scan would report, before the refusals, and fails nothing (RM9.591)", () => {
    const { dir, git, write, run } = repo();
    try {
      write("test/tables/t.ts", `["${"access"}ible.arch", "${"0a".repeat(32)}"],\n`);
      const untracked = run();
      expect(untracked.status).toBe(2); // the refusal of a file outside git's index, as before
      expect(untracked.stderr.indexOf("test/tables/t.ts:1")).toBeGreaterThanOrEqual(0);
      expect(untracked.stderr.indexOf("test/tables/t.ts:1")).toBeLessThan(untracked.stderr.indexOf("git add"));
      git("add", "-A");
      git("commit", "-q", "-m", "row");
      const listed = run("--list");
      expect(listed.status, listed.stderr).toBe(0);
      expect(listed.stderr).toContain(":test/tables/t.ts:generic-api-key:1");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("a linked node_modules with the wrong tools: says to remove the link before npm ci, root and workspace", () => {
    const { dir, git, write, run } = repo();
    const main = mkdtempSync(join(tmpdir(), "check-quick-main-"));
    try {
      const packages = {
        "": {},
        "packages/mcp": {},
        "node_modules/vitest": { version: "3.2.7" },
        "packages/mcp/node_modules/x": { version: "1.0.0" },
      };
      write("package-lock.json", JSON.stringify({ packages }));
      write("packages/mcp/package.json", "{}\n");
      mkdirSync(join(main, "node_modules", "vitest"), { recursive: true });
      mkdirSync(join(main, "mcp"));
      writeFileSync(join(main, "node_modules", "vitest", "package.json"), `{ "version": "2.1.9" }`);
      git("add", "-A");
      expect(linkedModules(dir)).toEqual([]);
      symlinkSync(join(main, "node_modules"), join(dir, "node_modules"), "junction");
      symlinkSync(join(main, "mcp"), join(dir, "packages/mcp/node_modules"), "junction");
      const links = [
        { path: join(dir, "node_modules"), real: realpathSync(join(main, "node_modules")) },
        { path: join(dir, "packages/mcp/node_modules"), real: realpathSync(join(main, "mcp")) },
      ];
      expect(linkedModules(dir)).toEqual(links);
      const r = run();
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toContain("vitest is 2.1.9, package-lock.json pins 3.2.7");
      expect(r.stderr).toContain("Do NOT run `npm ci` yet");
      const remove = process.platform === "win32" ? "[System.IO.Directory]::Delete('" : "unlink '";
      for (const l of links) {
        expect(r.stderr).toContain(`is a link to ${l.real}`);
        expect(r.stderr).toContain("node_modules'");
      }
      expect(r.stderr.split(remove)).toHaveLength(3);
      expect(r.stderr.indexOf(remove)).toBeLessThan(r.stderr.indexOf("Then run `npm ci`"));
    } finally {
      // The links first: a recursive delete must not reach through them.
      for (const l of ["node_modules", "packages/mcp/node_modules"])
        if (existsSync(join(dir, l))) unlinkSync(join(dir, l));
      rmSync(dir, { recursive: true, force: true });
      rmSync(main, { recursive: true, force: true });
    }
  }, 30_000);

  it("a tool that is not the lockfile's version, found where Node finds it (a borrowed node_modules too)", () => {
    const { dir, git, write, run } = repo();
    try {
      const lock = (v: string) => JSON.stringify({ packages: { "node_modules/vitest": { version: v } } });
      write("package-lock.json", lock("3.2.7"));
      write("node_modules/vitest/package.json", `{ "version": "2.1.9" }`);
      write(".gitignore", "node_modules\n");
      git("add", "-A");
      const r = run();
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toContain("vitest is 2.1.9, package-lock.json pins 3.2.7");
      expect(r.stderr).toContain("npm ci");
      write("tree/package-lock.json", lock("3.2.7"));
      expect(wrongTools(join(dir, "tree"))).toMatchObject([
        { installed: "2.1.9", at: join(dir, "node_modules/vitest") },
      ]);
      write("tree/package-lock.json", lock("2.1.9"));
      expect(wrongTools(join(dir, "tree"))).toEqual([]);
      expect(wrongTools(join(dir, "scripts")), "no lockfile: nothing to hold it to").toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(wrongTools(ROOT), "this checkout runs the locked tools").toEqual([]);
  }, 30_000);

  it("a docs build that holds dist/: stops and names it", () => {
    const { dir, git, write, run } = repo();
    try {
      write("test/fixtures/a.arch", "x\n");
      git("add", "-A");
      const lock = join(dir, ".git", "archlang-dist.lock");
      writeFileSync(lock, JSON.stringify({ name: "docs:build", pid: process.pid, since: Date.now() }));
      const r = run();
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toContain(`docs:build (process ${process.pid}`);
      expect(r.stdout).not.toContain("▶");
      expect(existsSync(lock), "it is not this run's to free").toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("a dist/ built from another src/: refuses before any step and names the one command (RM9.629)", () => {
    const { dir, git, write, run, calls } = repo();
    const flags = ["--base", "HEAD", "--no-drift", "--no-tests"];
    /** The calls the run made, after checking that it was let through and passed. */
    const passes = (first: string) => {
      const before = calls().length;
      const r = run(...flags);
      expect(r.status, r.stdout + r.stderr).toBe(0);
      expect(r.stdout.slice(r.stdout.indexOf("▶")).split("\n")[0]).toBe(`▶ ${first}`);
      expect(r.stderr).not.toContain("dist/");
      return calls().slice(before);
    };
    const refuses = () => {
      const before = calls().length;
      const r = run(...flags);
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toContain("dist/ was built from another src/");
      expect(r.stderr).toContain("Run `npm run build` first");
      expect(r.stdout).not.toContain("▶");
      expect(calls().slice(before)).toEqual([]);
      expect(run(...flags, "--list").status).toBe(0);
    };
    const dev = "npx tsc -p tsconfig.dev.json --noEmit";
    try {
      write("package.json", JSON.stringify({ workspaces: ["pkg"], exports: { ".": { types: "./dist/index.d.ts" } } }));
      write("pkg/package.json", "{}\n");
      write("src/a.ts", "export const a = 1;\n");
      write("dist/index.d.ts", "export {};\n");
      write(".gitignore", "dist\n");
      git("add", "-A");
      git("commit", "-q", "-m", "a core");
      // No record yet: a source newer than the build says "behind".
      utimesSync(join(dir, "dist/index.d.ts"), 1000, 1000);

      // Changes whose typecheck reads no build go on whatever dist/ holds: a page (no step), then src/ alone.
      write("docs/a.md", "a\n");
      git("add", "-A");
      const page = run(...flags);
      expect(page.status, page.stderr).toBe(0);
      expect(page.stdout).toContain("check:quick passed");
      write("src/a.ts", "export const a = 2;\n");
      expect(passes("biome (1 files)")).toContain("npx tsc --noEmit");

      // A script, then a workspace: each typecheck reads the core through dist/.
      write("scripts/x.mjs", "export const x = 1;\n");
      git("add", "-A");
      refuses();
      // What `npm run build` leaves: the record of this source.
      const build = () => {
        noteReading(dir);
        stamp(dir);
      };
      build();
      expect(passes("biome (2 files)")).toContain(dev);
      git("commit", "-qam", "a script");
      write("src/a.ts", "export const a = 3;\n");
      write("pkg/b.ts", "export const b = 1;\n");
      git("add", "-A");
      refuses();
      build();
      expect(passes("biome (2 files)")).toContain("npm -w pkg run typecheck");
      // An edit after the build is another source again, and undoing it is not.
      write("src/a.ts", "export const a = 4;\n");
      refuses();
      write("src/a.ts", "export const a = 3;\n");
      passes("biome (2 files)");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("runs ignore-generators beyond the cap for additions and rename destinations, even outside scanner roots", () => {
    const { dir, git, write, run } = repo();
    try {
      const guard = "test/ignore-generators.test.ts";
      write(guard, "");
      write("old.json", "{}");
      git("add", "-A");
      git("commit", "-q", "-m", "guard and existing file");
      const picks = () => {
        const result = run("--base", "HEAD", "--list", "--max", "0");
        expect(result.status, result.stderr).toBe(0);
        return result.stdout.split("\n").filter((line) => line.includes(`+ ${guard} `));
      };
      write("old.json", "[]");
      expect(picks()).toEqual([]);
      write("schemas/手写.json", "{}");
      git("add", "-A");
      expect(picks()).toEqual([expect.stringContaining("schemas/手写.json")]);
      git("commit", "-q", "-m", "schema");
      git("mv", "old.json", "another.json");
      expect(picks()).toEqual([expect.stringContaining("another.json")]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("names only the missed regressions on the exit line of both the plan and the run", () => {
    const { dir, git, write, run, calls } = repo();
    try {
      const { api, reader, author, corpus, law } = integrationFiles;
      for (const file of [api, "src/elements/dim.ts", "src/index.ts"]) write(file, "");
      // Keep this fixture import out of the real checkout's nearest-test graph.
      const dim = "../src/elements/dim.js";
      for (const file of [reader, author, corpus, law]) write(file, `import "${dim}";`);
      write("test/.durations.json", JSON.stringify({ [author]: 61 }));
      git("add", "-A");
      git("commit", "-qm", "checks");
      write("src/index.ts", "export function newReader() {}");
      write("src/elements/dim.ts", "export const dim = 1;");
      write(law, "// authored");
      const last = `NOT run here. CI will run ${corpus}, ${author}. check:quick EXIT=0`;
      for (const flags of [["--list"], []]) {
        const r = run("--base", "HEAD", "--max", "0", "--no-drift", ...flags);
        expect(r.status, r.stderr).toBe(0);
        expect(r.stdout.trimEnd().split("\n").at(-1)).toBe(last);
      }
      const ran = calls().filter((line) => line.includes("vitest"));
      for (const file of [api, reader, law])
        expect(
          ran.filter((line) => line.includes(file)),
          file,
        ).toHaveLength(1);
      for (const file of [corpus, author]) expect(ran.join(" ")).not.toContain(file);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 10_000);

  it("ranks importers of deleted and renamed files, never a deleted test or a replaced module", () => {
    const { dir, git, write, run } = repo();
    try {
      write("src/old.ts", "export {};");
      write("src/旧文件.ts", "export {};");
      write("src/live.ts", "export {};");
      write("src/helper.ts", 'import "./旧文件.js";');
      write("test/direct.test.ts", 'import "../src/old.js";');
      write("test/indirect.test.ts", 'import "../src/helper.js";');
      write("test/other.test.ts", 'import "../src/live.js";');
      write("test/deleted.test.ts", 'import "../src/old.js";');
      write("test/data.test.ts", 'read("old-data.txt");');
      write("old-data.txt", "data");
      git("add", "-A");
      git("commit", "-q", "-m", "inputs");
      git("mv", "src/old.ts", "src/new.ts");
      git("rm", "-q", "src/旧文件.ts", "old-data.txt");
      git("commit", "-q", "-m", "rename and delete");
      unlinkSync(join(dir, "test/deleted.test.ts"));
      const listed = run("--base", "HEAD~1", "--list");
      expect(listed.status, listed.stderr).toBe(0);
      expect(listed.stdout).toContain("test/direct.test.ts");
      expect(listed.stdout).toContain("test/indirect.test.ts");
      expect(listed.stdout).toContain("test/data.test.ts");
      expect(listed.stdout).not.toContain("test/deleted.test.ts");
      expect(listed.stdout).not.toContain("test/other.test.ts");
      const deleted = ["src/old.ts", "src/旧文件.ts", "old-data.txt", "test/deleted.test.ts"];
      expect(nearestTests(dir, [], deleted)).toEqual([
        "test/data.test.ts",
        "test/direct.test.ts",
        "test/indirect.test.ts",
      ]);
      expect(nearestTests(dir, [])).toEqual([]); // Non-gate callers see only their own inputs.
      // A live replacement wins even when a missing .ts was the old resolution.
      write("src/old.mjs", "export {};");
      expect(nearestTests(dir, [], ["src/old.ts"])).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("omits a branch-only tool suite deleted without staging the deletion", () => {
    const { dir, git, write, run } = repo();
    try {
      const suite = "test/tools-楼梯.test.ts";
      write("tools/楼梯/check.mjs", "");
      write(suite, 'import "../tools/楼梯/check.mjs";');
      git("add", "tools", suite);
      git("commit", "-qm", "new tool");
      unlinkSync(join(dir, suite));

      const listed = run("--list");
      expect(listed.status, listed.stderr).toBe(0);
      expect(listed.stdout).toContain("offline tool checks: 0 selected, 0 skipped (unrelated), 0 left to CI");
      expect(listed.stdout).not.toContain(suite);
      expect(listed.stdout).not.toContain("without Python");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("keeps following live fixtures after an unstaged deletion of a branch-only example", () => {
    const { dir, git, write, run } = repo();
    try {
      const missing = "tools/remodel/new.arch";
      const live = "tools/remodel/live.arch";
      write("test/tools-remodel.test.ts", 'read("new.arch"); read("cases.json");');
      write("tools/remodel/check.py", "");
      write("tools/remodel/cases.json", '["live.arch"]');
      write(live, "before");
      git("add", "tools", "test");
      git("commit", "-qm", "tool with nested fixtures");
      write(missing, "new");
      git("add", missing);
      git("commit", "-qm", "new example");
      unlinkSync(join(dir, missing));
      write(live, "after");

      const listed = run("--list", "--base", "HEAD~1");
      expect(listed.status, listed.stderr).toBe(0);
      expect(listed.stdout).toContain("offline tool checks: 1 selected");
      expect(listed.stdout).toContain(`test/tools-remodel.test.ts (tools/remodel/check.py for ${live}`);
      expect(listed.stdout).toContain("skips locally without Python");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("uses the gate's chosen base for live edits and deletions with two best merge bases", () => {
    const { dir, git, write, run } = repo();
    try {
      write("src/removed.ts", "export {};");
      write("test/uses.test.ts", 'import "../src/removed.js";');
      write("with space.txt", "data");
      write("test/data.test.ts", 'read("with space.txt");');
      git("add", "-A");
      git("commit", "-qm", "shared inputs");
      // Each branch merged the other's first commit, independently.
      git("branch", "peer");
      git("commit", "--allow-empty", "-qm", "left");
      git("switch", "-q", "peer");
      git("commit", "--allow-empty", "-qm", "right");
      const [left, right] = git("rev-parse", "mine", "peer").toString().trim().split("\n") as [string, string];
      git("merge", "--no-ff", "-qm", "right then left", left);
      git("switch", "-q", "mine");
      git("merge", "--no-ff", "-qm", "left then right", right);
      const bases = git("merge-base", "--all", "HEAD", "peer").toString().trim().split(/\r?\n/);
      expect(bases.sort()).toEqual([left, right].sort());

      write("with space.txt", "changed");
      const live = run("--list", "--base", "peer");
      expect(live.status, live.stderr).toBe(0);
      expect(live.stdout).toContain("test/data.test.ts");
      expect(live.stdout).not.toContain("test/uses.test.ts");
      git("rm", "-q", "-f", "with space.txt");
      unlinkSync(join(dir, "src/removed.ts"));
      const removed = run("--list", "--base", "peer");
      expect(removed.status, removed.stderr).toBe(0);
      expect(removed.stdout).toContain("test/uses.test.ts");
      expect(removed.stdout).toContain("test/data.test.ts");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("a merged train head: the branch's own test stays under --max 1, and the plan names the --base to use", () => {
    const { dir, git, write, run } = repo();
    try {
      const t = `it("x", () => 1);\n`;
      write("test/z-mine.test.ts", t);
      git("add", "-A");
      git("commit", "-q", "-m", "mine");
      expect(run("--list").stdout).not.toContain("this branch merges");
      git("switch", "-q", "-c", "train", "main");
      for (let i = 0; i < 3; i++) write(`test/a-train-${i}.test.ts`, t);
      git("add", "-A");
      git("commit", "-q", "-m", "train");
      const head = git("rev-parse", "HEAD").toString().trim();
      git("switch", "-q", "mine");
      git("merge", "-q", "--no-ff", "-m", "merge train", "train");
      const out = run("--list", "--max", "1").stdout;
      expect(out).toContain("test/z-mine.test.ts");
      expect(out).not.toContain("a-train-");
      expect(out).toContain(`npm run check:quick -- --base ${head}`);
      expect(run("--list", "--base", head).stdout).not.toContain("a-train-");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("check-quick.mjs runs every step and reports the failures together (RM9.573)", () => {
  const copyStaged = gitTemplate((dir) => {
    copyBranch(dir);
    writeFileSync(join(dir, "test", "mine.test.ts"), "export {};\n");
    gitIn(dir)("add", "-A");
  });

  /** The gate over a tiny repository with stand-ins for `npx` and `npm`: each logs its call and exits as told. */
  const rig = (fails: Record<string, number>, slow: SlowRow[] | null = []) => {
    const dir = mkdtempSync(join(tmpdir(), "check-quick-all-"));
    copyStaged(dir);
    const { env, calls } = standIns(dir, fails, slow);
    const run = (...args: string[]) => {
      const r = spawnSync(process.execPath, [join(dir, "scripts", "check-quick.mjs"), ...args], {
        cwd: dir,
        encoding: "utf8",
        env,
      });
      return { status: r.status, stdout: r.stdout, stderr: r.stderr, calls: calls() };
    };
    return { dir, run };
  };
  const last = (s: string) => s.trimEnd().split("\n").pop();

  it("a red early step hides none after it; both are named and the exit code is the first one's", () => {
    // The guards' run holds the always-run guards, the second one the branch's own test.
    const { dir, run } = rig({ "agent-text-hygiene": 7, "tsconfig.dev.json": 5 });
    try {
      const r = run("--base", "main", "--no-drift");
      // tsc is judged before the tests, so its code is the run's.
      expect(r.status, r.stderr).toBe(5);
      expect(
        r.calls.some((c) => c.includes("test/mine.test.ts") && c.includes("vitest")),
        "the later run ran",
      ).toBe(true);
      expect(r.stderr).toMatch(/2 of \d steps failed/);
      const report = r.stderr.slice(r.stderr.indexOf("steps failed"));
      expect(report).toContain("✗ tsc");
      expect(report).toContain("✗ vitest: the cheap whole-tree and text guards");
      expect(report).not.toContain("the test files this branch changed");
      expect(r.stdout).not.toContain("check:quick passed");
      expect(last(r.stdout)).toBe("check:quick EXIT=5");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("green everywhere is still green, with every step run once", () => {
    const { dir, run } = rig({});
    try {
      const r = run("--base", "main");
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toContain("check:quick passed");
      expect(r.calls.filter((c) => c.includes("check:drift"))).toHaveLength(1);
      expect(r.calls.filter((c) => c.includes("vitest"))).toHaveLength(2);
      expect(last(r.stdout)).toBe("check:quick EXIT=0");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("a changed digest table is told to run digest:preview, in the plan and at the end; --digests runs it (RM9.579)", () => {
    const { dir, run } = rig({});
    const told = "run `npm run digest:preview`";
    try {
      expect(run("--base", "main", "--no-drift", "--no-tests").stdout).not.toContain(told);
      mkdirSync(join(dir, "test", "corpus-digests"), { recursive: true });
      writeFileSync(join(dir, "test", "corpus-digests", "whole.ts"), "export {};\n");
      gitIn(dir)("add", "-A");
      const r = run("--base", "main", "--no-drift", "--no-tests");
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout.split(told)).toHaveLength(3);
      const all = run("--base", "main", "--no-drift", "--no-tests", "--digests");
      expect(all.stdout).not.toContain(told);
      expect(all.calls.filter((c) => c.includes("digest:preview"))).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(digestTableNote(["test/byte-identity-baseline.ts"])).toContain(told);
    expect(
      digestTableNote(["test/route-byte-identity.test.ts", "test/keep-byte-identity-baseline.ts"]),
    ).toBeUndefined();
  }, 60_000);

  it("a src/ change runs the offline golden gate, which writes nothing; no other change does (RM9.591)", () => {
    const { dir, run } = rig({ "eval:ci": 4 });
    const evals = (calls: string[]) => calls.filter((c) => c.includes("eval:ci"));
    try {
      const none = run("--base", "main", "--no-drift");
      expect(none.status, none.stderr).toBe(0);
      expect(evals(none.calls)).toEqual([]);

      mkdirSync(join(dir, "src"), { recursive: true });
      writeFileSync(join(dir, "src", "rule.ts"), "export {};\n");
      gitIn(dir)("add", "-A");
      const r = run("--base", "main", "--no-drift", "--no-tests");
      expect(evals(r.calls)).toEqual(["npm run -s eval:ci -- --no-write"]);
      expect(r.status, r.stderr).toBe(4);
      expect(r.stderr).toContain("✗ eval:ci (the offline golden gate). Find the warning that moved");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("a change to a file the playground is built from measures its paths, last, and is red over a budget (RM9.602)", () => {
    const { dir, run } = rig({ "size:embed": 1 });
    const sizes = (calls: string[]) => calls.filter((c) => c.includes("size:embed"));
    const write = (f: string, text: string) => {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
      gitIn(dir)("add", "-A");
    };
    try {
      // The pages and what they load are on the base; an unrelated module sits beside them.
      write("playground/vite.config.js", "export default {};\n");
      write("playground/index.html", '<script type="module" src="/src/main.ts"></script>\n');
      write("playground/src/main.ts", 'import { a } from "./a.js";\na();\n');
      write("playground/src/a.ts", "export const a = () => 1;\n");
      write("playground/src/unused.ts", "export const u = 1;\n");
      gitIn(dir)("commit", "-q", "-m", "a playground");

      write("playground/src/unused.ts", "export const u = 2;\n");
      const none = run("--base", "HEAD", "--no-drift");
      expect(none.status, none.stderr).toBe(0);
      expect(sizes(none.calls)).toEqual([]);

      write("playground/src/a.ts", "export const a = () => 2;\n");
      const r = run("--base", "HEAD", "--no-drift");
      expect(sizes(r.calls)).toEqual(["npm run -s size:embed -- --brief --reuse-dist"]);
      expect(r.calls.at(-1)).toContain("size:embed");
      expect(r.status, r.stderr).toBe(1);
      expect(r.stderr).toContain("✗ size:embed");
      expect(r.stderr).toContain("a raise is the owner's");
      expect(r.stderr).toContain("chunk and marker");
      expect(r.stderr).toContain("load it on demand");
      expect(r.stdout).not.toContain("check:quick passed");

      // Another version of a package builds another `dist/` from the same source.
      write("package-lock.json", "{}\n");
      expect(sizes(run("--base", "HEAD", "--no-drift", "--no-tests").calls).at(-1)).toBe(
        "npm run -s size:embed -- --brief",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("on a Node the playground cannot build on, the size is left to CI, said twice, and nothing fails (RM9.602)", () => {
    const { dir, run } = rig({ "size:embed": 1 });
    const write = (f: string, text: string) => {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
      gitIn(dir)("add", "-A");
    };
    const lock = (node: string) =>
      write(
        "package-lock.json",
        JSON.stringify({
          packages: {
            "node_modules/vite": { version: "6.0.0", engines: { node: ">=18.0.0" } },
            "playground/node_modules/vite": { version: "8.0.0", engines: { node } },
          },
        }),
      );
    try {
      write("playground/vite.config.js", "export default {};\n");
      write("playground/index.html", '<script type="module" src="/src/main.ts"></script>\n');
      write("playground/src/main.ts", "export {};\n");
      lock("^98.1.0 || >=99.0.0");
      gitIn(dir)("commit", "-q", "-m", "a playground");
      write("playground/src/main.ts", "export const a = 1;\n");
      const r = run("--base", "HEAD", "--no-drift", "--no-tests");
      expect(r.status, r.stderr).toBe(0);
      expect(r.calls.filter((c) => c.includes("size:embed"))).toEqual([]);
      expect(r.stdout).toContain("check:quick passed");
      const said = `size was NOT measured: its build needs Node ^98.1.0 || >=99.0.0, this is ${process.version}. CI measures it`;
      expect(r.stdout.split(said)).toHaveLength(3);

      // The control: the same change on a Node that can.
      lock(">=18.0.0");
      const able = run("--base", "HEAD", "--no-drift", "--no-tests");
      expect(able.calls.filter((c) => c.includes("size:embed"))).toHaveLength(1);
      expect(able.status).toBe(1);
      expect(able.stdout).not.toContain("NOT measured");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("a slow test with no limit of its own fails the gate in a file the branch changed, and in no other (RM9.591)", () => {
    const row = (file: string) => ({ file, test: `slow in ${file}`, ms: 1700 });
    const { dir, run } = rig({}, [row("test/mine.test.ts"), row("test/agent-text-hygiene.test.ts")]);
    try {
      const r = run("--base", "main", "--no-drift");
      expect(r.status, r.stderr).toBe(1);
      const end = r.stderr.slice(r.stderr.indexOf("steps failed"));
      expect(end).toContain("test/mine.test.ts > slow in test/mine.test.ts (1.7 s)");
      expect(end).toContain("{ timeout: 60_000 }");
      expect(r.stderr).not.toContain("slow in test/agent-text-hygiene.test.ts");
      expect(r.stdout).not.toContain("check:quick passed");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("a test of the branch's near the limit it was given fails the gate, another's does not (RM9.629)", () => {
    const row = (file: string) => ({ file, test: `near in ${file}`, ms: 18_900, limit: 30_000 });
    const { dir, run } = rig({}, [row("test/mine.test.ts"), row("test/agent-text-hygiene.test.ts")]);
    try {
      const r = run("--base", "main", "--no-drift");
      expect(r.status, r.stderr).toBe(1);
      const end = r.stderr.slice(r.stderr.indexOf("steps failed"));
      expect(end).toContain("near in test/mine.test.ts (18.9 s of its 30 s limit, 63 %)");
      expect(r.stderr).not.toContain("near in test/agent-text-hygiene.test.ts");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("a test run that leaves no word on its slow tests is no pass (RM9.591)", () => {
    const { dir, run } = rig({}, null);
    try {
      const r = run("--base", "main", "--no-drift");
      expect(r.status, r.stderr).toBe(1);
      expect(r.stderr).toContain("left no report of its slow tests");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    // Beside a red run too, which keeps its own exit code.
    const red = rig({ "test/mine.test.ts": 7 }, null);
    try {
      const r = red.run("--base", "main", "--no-drift");
      expect(r.status, r.stderr).not.toBe(0);
      expect(r.stderr).toContain(
        "slow tests of vitest: the test files this branch changed (1 file). vitest left no report",
      );
    } finally {
      rmSync(red.dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("--only runs the named files alone, under the lock, and never reads as the gate", () => {
    const { dir, run } = rig({ "red.test.ts": 1 });
    try {
      writeFileSync(join(dir, "test", "red.test.ts"), "export {};\n");
      const ok = run("--only", "./test/mine.test.ts");
      expect(ok.status, ok.stderr).toBe(0);
      expect(ok.calls).toHaveLength(1);
      expect(ok.calls[0]).toMatch(/^npx vitest run .*test\/mine\.test\.ts --reporter/);
      expect(ok.stdout).toContain("This is NOT the gate");
      expect(ok.stdout).not.toMatch(/check:quick passed|^check:quick EXIT/m);
      expect(last(ok.stdout)).toBe("check:quick --only EXIT=0");

      const red = run("--only", "test/mine.test.ts", "test/red.test.ts");
      expect(red.status).toBe(1);
      expect(last(red.stdout)).toBe("check:quick --only EXIT=1");

      for (const args of [["--only"], ["--only", "test/gone.test.ts"], ["--only", "src/a.ts"]]) {
        const r = run(...args);
        expect(r.status, args.join(" ")).toBe(2);
        expect(r.stderr).toContain("Nothing ran");
      }
      const mixed = run("--only", "test/mine.test.ts", "--fix");
      expect(mixed.status).toBe(2);
      expect(mixed.stderr).toContain("no other flag (--fix)");
      expect(mixed.calls, "a refusal starts nothing").toHaveLength(2);

      const lock = join(dir, ".git", "archlang-dist.lock");
      writeFileSync(lock, JSON.stringify({ name: "docs:build", pid: process.pid, since: Date.now() }));
      const held = run("--only", "test/mine.test.ts");
      expect(held.status).toBe(2);
      expect(held.stderr).toContain("docs:build");
      expect(held.calls).toHaveLength(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("check-quick.mjs --only under the real vitest (RM9.573)", () => {
  // A nested worktree can run this suite on an ancestor's Vitest. The scratch repo can
  // only link the worktree's own install, or npx may fetch a different major version.
  const runner = process.platform === "win32" ? "vitest.cmd" : "vitest";
  function localModules(root: string): string {
    const modules = join(root, "node_modules");
    const bin = join(modules, ".bin", runner);
    if (!statSync(bin, { throwIfNoEntry: false })?.isFile()) {
      const links = linkedModules(root);
      const warning = links.length ? "Remove only the node_modules links before installing. " : "";
      throw new Error(
        `Missing local Vitest at ${bin}. ${warning}Run \`npm ci\` in this worktree (${root}) before check:quick.`,
      );
    }
    return modules;
  }

  it("requires the worktree's own Vitest even when its parent has one", async () => {
    await withTmpDir((parent) => {
      const root = join(parent, "worktree");
      mkdirSync(root);
      mkdirSync(join(parent, "node_modules", ".bin"), { recursive: true });
      writeFileSync(join(parent, "node_modules", ".bin", runner), "");
      expect(() => localModules(root)).toThrow(/Missing local Vitest.*npm ci.*worktree/);
      mkdirSync(join(root, "node_modules"));
      expect(() => localModules(root)).toThrow(/npm ci/);
    });
  });

  it("runs the file you named and not one whose path holds its path; a file it did not foresee is an error", () => {
    const modules = localModules(ROOT);
    // `given` is the path the system hands out, on a Windows runner with an 8.3 short name in it (`RUNNER~1`).
    const given = mkdtempSync(join(tmpdir(), "check-quick-only-real-"));
    const dir = realpathSync.native(given);
    try {
      copyGate(dir);
      symlinkSync(modules, join(dir, "node_modules"), "junction");
      const put = (f: string, text = "") => {
        mkdirSync(dirname(join(dir, f)), { recursive: true });
        writeFileSync(join(dir, f), text);
      };
      put("package.json", `{ "type": "module", "workspaces": [] }\n`);
      put(
        "vitest.config.mjs",
        `export default { test: { include: ["test/**/*.test.ts", "packages/*/test/**/*.test.ts"] } };\n`,
      );
      const test = `import { it } from "vitest";\nit("ran " + import.meta.url, () => {});\n`;
      for (const f of ["test/roof.test.ts", "packages/x/test/roof.test.ts", "packages/x/test/ROOF.test.ts"])
        put(f, test);
      put("test/other.test.ts", test);
      put(".gitignore", "node_modules\npackages/hidden/\n");
      gitIn(dir)("init", "-q", "-b", "main");
      // A run inside a run: this worker's own variables are not the child's.
      const env = Object.fromEntries(
        Object.entries(process.env).filter(([k]) => !/^(?:VITEST|TEST$|NODE_ENV$)/.test(k)),
      );
      const onlyIn = (root: string, ...files: string[]) => {
        const r = spawnSync(process.execPath, [join(root, "scripts", "check-quick.mjs"), "--only", ...files], {
          cwd: root,
          encoding: "utf8",
          env: { ...env, NO_COLOR: "1" },
        });
        return { status: r.status, out: r.stdout + r.stderr };
      };
      const only = (...files: string[]) => onlyIn(dir, ...files);
      const one = only("test/roof.test.ts");
      expect(one.status, one.out).toBe(0);
      expect(one.out).toMatch(/Test Files {2}1 passed \(1\)/);
      expect(one.out).not.toContain("packages/x/test/");
      // Vite loads nothing from a Windows path with a `~`, so the script must take the long form of its own root.
      const short = onlyIn(given, "test/roof.test.ts");
      expect(short.status, short.out).toBe(0);
      expect(short.out).toMatch(/Test Files {2}1 passed \(1\)/);
      const both = only("test/roof.test.ts", "packages/x/test/roof.test.ts");
      expect(both.status, both.out).toBe(0);
      expect(both.out).toMatch(/Test Files {2}2 passed \(2\)/);

      // git does not list it, so it cannot be excluded; vitest still finds it.
      put("packages/hidden/test/roof.test.ts", test);
      const more = only("test/roof.test.ts");
      expect(more.status, more.out).toBe(1);
      expect(more.out).toContain("ran unasked: packages/hidden/test/roof.test.ts");
    } finally {
      // The link first: a recursive delete must not follow it.
      unlinkSync(join(dir, "node_modules"));
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});

describe(".gitignore and a linked node_modules (RM9.573)", () => {
  it("git add -A leaves out a node_modules that is a link, at the root and in a workspace", () => {
    const dir = mkdtempSync(join(tmpdir(), "ignore-link-"));
    const links = [join(dir, "node_modules"), join(dir, "packages", "mcp", "node_modules")];
    try {
      copyFileSync(join(ROOT, ".gitignore"), join(dir, ".gitignore"));
      const real = join(dir, ".git-elsewhere");
      mkdirSync(real);
      mkdirSync(join(dir, "packages", "mcp"), { recursive: true });
      for (const l of links) symlinkSync(real, l, "junction");
      const git = gitIn(dir);
      git("init", "-q");
      git("add", "-A");
      expect(git("ls-files").toString().trim()).toBe(".gitignore");
    } finally {
      for (const l of links) if (existsSync(l)) unlinkSync(l);
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("listedTrees", () => {
  it("reads a bare folder literal next to a directory call", () => {
    const text = `import { readdirSync } from "node:fs";\nconst files = readdirSync(join(ROOT, "test"));`;
    expect([...listedTrees(text)]).toEqual(["test"]);
    expect([...listedTrees(`readdirSync(join(ROOT, "..", "src"))`)]).toEqual(["src"]);
  });

  it("does not take a subfolder or a file for the tree", () => {
    expect([...listedTrees(`readdirSync(join(ROOT, "test/fixtures"))`)]).toEqual([]);
    expect([...listedTrees(`readdirSync(d); const p = "../src/index.js"`)]).toEqual([]);
  });

  it("distinguishes directory arguments from filenames, labels and other trees", () => {
    const code = 'readdirSync(join(ROOT, "packages")); readFileSync(join(ROOT, "src", "index.ts"));';
    expect([...listedTrees(code)]).toEqual(["packages"]);
    expect([...listedTrees('readdirSync("data"); const label = "src";')]).toEqual([]);
    expect([...listedTrees('readdirSync(join(ROOT, "test", "fixtures"));')]).toEqual([]);
  });

  it("does not expand files and narrow source walks to the whole tree", () => {
    const code = 'readdirSync(resolve("src/view")); readFileSync(resolve("src/backends/font.ts"));';
    expect([...listedTrees(code, ["src/lint.ts"])]).toEqual([]);
    expect([...listedTrees(code, ["src/viewer.ts"])]).toEqual([]);
    expect([...listedTrees(code, ["src/view/camera.ts"])]).toEqual(["src"]);
    expect([...listedTrees('readdirSync(join(ROOT, "src", "cli"))', ["src/lint.ts"])]).toEqual([]);
    expect([...listedTrees('execFileSync("git", ["ls-files", "--", "src"]);')]).toEqual(["src"]);
  });

  it("handles repeated unfinished directory lists and still sees the final scan", () => {
    const code = 'const ROOTS = ["src", '.repeat(10_000);
    expect([...listedTrees(code + 'readdirSync("packages")')]).toEqual(["packages"]);
  }, 30_000);

  it("follows a directory constant only when the listing takes it as its argument", () => {
    const code = [
      'const label = "src";',
      'const folder = "packages/drawing/src/";',
      'const other = "packages/drawing/test";',
      'readdirSync(folder, { recursive: true, encoding: "utf8" });',
      'readFileSync(join(other, "cases.ts"));',
    ].join("\n");
    for (const path of ["packages/drawing/src/a.ts", "packages/drawing/src/mesh/图.ts"])
      expect([...listedTrees(code, [path])], path).toEqual(["packages"]);
    for (const path of [
      "src/a.ts",
      "packages/drawing/src-old/a.ts",
      "packages/drawing/test/cases.ts",
      "packages/other/src/a.ts",
      "packages/drawing/src/notes.md",
    ])
      expect([...listedTrees(code, [path])], path).toEqual([]);
  });

  it("distinguishes a filtered file walk from the default plan walk and a quoted example", () => {
    const walk = 'walkFiles("src", (n) => n.endsWith(".ts")).map((p) => readFileSync(p));';
    expect([...scannedTrees(walk)]).toEqual(["src"]);
    expect([...listedTrees('walkFiles("test"); walkFiles("eval");')]).toEqual([]);
    expect([...listedTrees('`readdirSync("packages/demo/src");`', ["packages/demo/src/a.ts"])]).toEqual([]);
  });

  it("takes the folders a git-ls-files pattern names", () => {
    const text = `execFileSync("git", ["ls-files"]); const SCANNED = /^(?:scripts\\/.+|(?:src|eval)\\/.+\\.ts|\\.claude\\/hooks\\/[^/]+)$/;`;
    expect([...listedTrees(text)].sort()).toEqual([".claude", "eval", "scripts", "src"]);
  });

  it("is empty for a test that lists nothing", () => {
    expect([...listedTrees(`const a = join(ROOT, "src");`)]).toEqual([]);
  });
});

describe("scannedTrees: a source-tree scanner is a test that lists a source root and reads what it finds", () => {
  const scan = `import { readdirSync, readFileSync } from "node:fs";\nreaddirSync(join(ROOT, "src")).map((f) => readFileSync(f));`;

  it("takes a test that lists src/ and reads the files", () => {
    expect([...scannedTrees(scan)]).toEqual(["src"]);
  });

  it("leaves out a test that lists a root but reads nothing", () => {
    expect([...scannedTrees(`readdirSync(join(ROOT, "src"));`)]).toEqual([]);
  });

  it("leaves out a corpus test: it lists examples/ and imports the core to run it", () => {
    // The folder is a variable so this file holds no literal corpus listing (`no-duplicate-helpers` scans it).
    const corpusDir = "examples";
    const listing = `readdirSync(join(ROOT, "${corpusDir}"));`;
    const entry = "index.js";
    const corpus = `${scan}\nimport { compile } from "../src/${entry}";\n${listing}`;
    expect([...scannedTrees(corpus)]).toEqual([]);
    // Listing examples/ without the core is still a scanner.
    expect([...scannedTrees(`${scan}\n${listing}`)]).toEqual(["src"]);
  });

  it("leaves out a workspace test: its src/ is the workspace's, not the repo's", () => {
    expect([...scannedTrees(scan, "packages/mcp/test/server.test.ts")]).toEqual([]);
  });
});

describe("treeGuards: the scanners no import reaches", () => {
  it("pins the ceiling on files: raising it is the owner's call, so a change must be deliberate", () => {
    expect(TREE_MAX_FILES).toBe(36);
  });

  it("finds a scan in a helper and leaves unrelated paths out of the source scan", () => {
    const scripts = files_(realTreeGuards(["scripts/gen-doors.ts"]));
    expect(scripts).toContain("test/sync-main.test.ts");
    const src = files_(realTreeGuards(["src/lint.ts"], Infinity, Infinity));
    const unrelated = [
      "dataset",
      "docs-page-meta",
      "docs-sync-list",
      "font-url-bundlers",
      "iso-camera",
      "algebra-leaf",
    ];
    for (const name of unrelated) expect(src).not.toContain(`test/${name}.test.ts`);
  }, 30_000);

  it("follows helper cycles once and never follows another test", () => {
    const dir = mkdtempSync(join(tmpdir(), "gate-helpers-"));
    try {
      mkdirSync(join(dir, "test"));
      const modules = {
        "test/guard.test.ts": 'import "./bridge.js";',
        "test/other.test.ts": 'import "./guard.test.js";',
        "test/bridge.ts": 'import "./walk.js";',
        "test/walk.ts": 'import "./bridge.js"; readdirSync("packages").map((f) => readFileSync(f));',
      };
      for (const [f, source] of Object.entries(modules)) writeFileSync(join(dir, f), source);
      const guards = treeGuards(dir, ["packages/demo/src/x.ts"], Object.keys(modules));
      expect(files_(guards)).toEqual(["test/guard.test.ts"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps this test's synthetic core import out of the gate's import graph", () => {
    const direct = guardImports(ROOT, "test/gate-select.test.ts");
    expect(direct.has("src/index.ts")).toBe(false);
    expect(direct.has("src/elements/dim.ts")).toBe(false);
  });

  it("a changed test file wakes no-cli-spawn", () => {
    expect(files_(realTreeGuards(["test/cache.test.ts"]))).toContain("test/no-cli-spawn.test.ts");
  }, 30_000);

  it("a changed playground or editor file wakes the scanners of that folder, a folder beside it none", () => {
    const text = `readdirSync(join(ROOT, "playground/test")); const T_ROOTS = ["test", "editors/vscode/test"];`;
    expect([...listedTrees(text, ["playground/test/a.test.ts"])].sort()).toEqual(["playground", "test"]);
    expect([...listedTrees(text, ["editors/vscode/test/a.test.ts"])].sort()).toEqual(["editors", "test"]);
    expect([...listedTrees(text, ["playground/src/a.ts"])]).toEqual(["test"]);
    for (const f of ["playground/test/share.test.ts", "editors/vscode/test/x.test.ts"])
      expect(files_(realTreeGuards([f])), f).toContain("test/process-time-limits.test.ts");
  }, 30_000);

  it("a changed src/ file wakes the provenance walk and the escaper-chain scan", () => {
    const got = files_(realTreeGuards(["src/cli/commands-analyze.ts"]));
    expect(got).toContain("test/lint-provenance.test.ts");
    expect(got).toContain("test/no-replace-chain-escapers.test.ts");
  }, 30_000);

  it("keeps the guards of the changed source subtrees", () => {
    const changed = ["src/algebra/x.ts", "src/view/camera.ts", "src/cli/io.ts"];
    const got = files_(realTreeGuards(changed));
    for (const name of ["algebra-leaf", "iso-camera", "cli-io-seam"]) expect(got).toContain(`test/${name}.test.ts`);
  }, 30_000);

  it("a changed eval/ or scripts/ file wakes the escaper-chain scan, a changed docs page wakes none", () => {
    expect(files_(realTreeGuards(["eval/l2-run.ts"]))).toContain("test/no-replace-chain-escapers.test.ts");
    expect(files_(realTreeGuards(["scripts/gen-module-map.ts"]))).toContain("test/no-replace-chain-escapers.test.ts");
    expect(realTreeGuards(["docs/agents/commands.md"])).toEqual([]);
  }, 30_000);

  it("a data file under a tree wakes nothing", () => {
    expect(realTreeGuards(["src/error-catalog/rooms.json"])).toEqual([]);
  }, 30_000);

  it("on the real tree, for a change under every tree: the ceiling on files, the budget on the 1-s scanners", () => {
    const got = realTreeGuards(["src/lint.ts", "test/a.test.ts", "scripts/a.mjs", "eval/a.ts", ".claude/hooks/a.mjs"]);
    expect(got.length).toBeLessThanOrEqual(TREE_MAX_FILES);
    const budgeted = got.filter((g) => (g.secs ?? 0) >= TREE_FREE_SECS);
    expect(budgeted.length).toBeGreaterThan(0);
    expect(budgeted.reduce((a, g) => a + (g.secs ?? 0), 0)).toBeLessThanOrEqual(TREE_MAX_SECS);
  }, 30_000);

  describe("on a temp tree", () => {
    let dir = "";
    const scanner = `import { readdirSync, readFileSync } from "node:fs";\nreaddirSync("src").map((f) => readFileSync(f));\n`;
    const wide = `${scanner}readdirSync("scripts").map((f) => readFileSync(f));\n`;
    const names = (l: Pick[]) => files_(l).map((f) => f.replace(/^test\/|\.test\.ts$/g, ""));
    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), "gate-tree-"));
      mkdirSync(join(dir, "test"), { recursive: true });
      for (const n of ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]) {
        writeFileSync(join(dir, "test", `${n}.test.ts`), scanner);
      }
      writeFileSync(join(dir, "test", "wide.test.ts"), wide);
      writeFileSync(join(dir, "test", "slow.test.ts"), scanner);
      writeFileSync(join(dir, "test", "not-a-scanner.test.ts"), `it("x", () => 1);\n`);
      // `a`..`g`, `slow` and `wide` are recorded; `h`..`j` are not (costed at 0.5).
      const rec: Record<string, number> = { a: 0.1, b: 0.2, c: 0.3, d: 0.8, e: 0.9, f: 1.0, g: 1.1, slow: 9, wide: 5 };
      writeFileSync(
        join(dir, "test", ".durations.json"),
        JSON.stringify(Object.fromEntries(Object.entries(rec).map(([k, v]) => [`test/${k}.test.ts`, v]))),
      );
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    const all = () =>
      ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "wide", "not-a-scanner"].map((n) => `test/${n}.test.ts`);

    it("takes every scanner within the budget: the fewest trees first, then the cheapest", () => {
      expect(names(treeGuards(dir, ["src/x.ts"], all()))).toEqual([
        "a",
        "b",
        "c",
        "h",
        "i",
        "j",
        "d",
        "e",
        "f",
        "g",
        "wide",
      ]);
    });

    it("takes every sub-second scanner free of the budget, and cuts a 1-s one that no longer fits", () => {
      // a..e and h..j are under TREE_FREE_SECS (1): all in, whatever the seconds.
      expect(names(treeGuards(dir, ["src/x.ts"], all(), 30, 0))).toEqual(["a", "b", "c", "h", "i", "j", "d", "e"]);
      // f (1.0) fits 1.0; g (1.1) would make 2.1.
      expect(names(treeGuards(dir, ["src/x.ts"], all(), 30, 1.0))).toEqual([
        "a",
        "b",
        "c",
        "h",
        "i",
        "j",
        "d",
        "e",
        "f",
      ]);
      const got = treeGuards(dir, ["src/x.ts"], all(), 30, 5.95); // f + g cost 2.1; `wide` costs 5 more
      expect(names(got)).not.toContain("wide");
      expect(got).toHaveLength(10);
    });

    it("holds the ceiling on files, whatever the seconds", () => {
      expect(names(treeGuards(dir, ["src/x.ts"], all(), 3, 100))).toEqual(["a", "b", "c"]);
    });

    it("keeps a dedicated scanner ahead of a free wider scan at the file ceiling", () => {
      const pair = ["test/wide.test.ts", "test/f.test.ts"] as const;
      const take = (secs: number) =>
        names(treeGuards(dir, ["src/x.ts"], pair, 1, secs, { [pair[0]]: 0.9, [pair[1]]: 1 }));
      expect(take(1)).toEqual(["f"]);
      expect(take(0.9)).toEqual(["wide"]);
    });

    it("costs a scanner with no record at a small default, not at infinity", () => {
      const got = treeGuards(dir, ["src/x.ts"], ["test/h.test.ts"]) as Pick[];
      expect(got.map((g) => g.secs)).toEqual([0.5]);
    });

    it("ranks a scanner dedicated to the woken tree before one that lists several, even a dearer one", () => {
      expect(names(treeGuards(dir, ["src/x.ts"], ["test/wide.test.ts", "test/slow.test.ts"]))).toEqual([
        "slow",
        "wide",
      ]);
    });
  });
});

// Each case here reads every test file of the checkout. Measured on a four-core Linux container: 0.3 to 4.1 s, so not all
// fit in the default 5 s on a Windows runner that takes twice as long.
describe("structureTests: the tests of how src/ is put together (TR59)", () => {
  type Found = Pick & { secs: number };
  const structure = (changed: string[], durations: Record<string, number> = {}) =>
    structureTests(ROOT, changed, files, durations, inputs) as Found[];
  const source = (name: string) => inputs.text(`test/${name}.test.ts`) as string;

  it("a change to any module of src/ runs import-closure, beyond every budget", () => {
    const closure = "test/import-closure.test.ts";
    const sample = files.filter((f) => /^src\/.*\.ts$/.test(f)).filter((_, i) => i % 60 === 0);
    expect(sample.length).toBeGreaterThan(5);
    for (const f of sample) expect(files_(structure([f])), f).toContain(closure);
    const p = planTests({ ROOT, changed: ["src/new.ts"], files, related: [], inputs, max: 0, handSecs: 0 }) as {
      picked: string[];
    };
    expect(p.picked.filter((t) => t === closure)).toHaveLength(1);
  }, 30_000);

  it("finds them by what they do: a walk of src/, of its imports, or a TypeScript program", () => {
    const got = new Map(structure(["src/new.ts"]).map((g) => [g.file, g.why]));
    for (const [name, sign] of [
      ["pure-guard", "readdirSync("],
      ["import-closure", "selectionInputs("],
      ["compile-path-off", "helpers/import-walk.js"],
      ["index-values", "ts.createProgram"],
      // Their own walk, from one entry, with no helper.
      ["describe-overlay-blind", "isImportDeclaration("],
      ["share-browser-safe", "isImportDeclaration("],
      ["iso-describe-blind", "isImportDeclaration("],
    ] as const) {
      expect(source(name), name).toContain(sign);
      expect([...got.keys()], name).toContain(`test/${name}.test.ts`);
    }
    // One that only compiles plans, and the scan of a folder the change is not in.
    for (const name of ["door-enums", "iso-camera"]) expect([...got.keys()]).not.toContain(`test/${name}.test.ts`);
    expect(files_(structure(["src/view/new.ts"]))).toContain("test/iso-camera.test.ts");
    // An edit to the walking model alone runs the test that keeps the overlay out of describe().
    const blind = "test/describe-overlay-blind.test.ts";
    expect(files_(structure(["src/analyze/nav-grid.ts"], readDurations(ROOT, inputs)))).toContain(blind);
  }, 30_000);

  it("wakes for code under src/ alone, a deleted module too", () => {
    for (const f of ["scripts/smoke.mjs", "test/cache.test.ts", "docs/testing.md", "packages/mcp/src/server.ts"])
      expect(structure([f]), f).toEqual([]);
    const gone = { ROOT, changed: [], gone: ["src/was.ts"], files, related: [], inputs };
    expect((planTests(gone) as { picked: string[] }).picked).toContain("test/import-closure.test.ts");
  }, 30_000);

  it("a dear one is left to the other rules, a held price counted in full; one with no record runs", () => {
    const file = "test/index-values.test.ts";
    expect(files_(structure(["src/new.ts"], { [file]: STRUCTURE_SECS }))).toContain(file);
    expect(files_(structure(["src/new.ts"], { [file]: STRUCTURE_SECS + 0.1 }))).not.toContain(file);
    expect(files_(structure(["src/new.ts"]))).toContain(file);
    const held = Object.entries(HELD_PRICES as Record<string, { table: number }>).filter(
      ([, h]) => h.table > STRUCTURE_SECS,
    );
    expect(held.length).toBeGreaterThan(0);
    const charged = chargedTable(Object.fromEntries(held.map(([f, h]) => [f, h.table])));
    const got = files_(structure(["src/new.ts"], charged));
    for (const [f] of held) expect(got, f).not.toContain(f);
  }, 30_000);

  it("names one over the limit that no rule runs, once", () => {
    const file = "test/index-values.test.ts";
    const options = { ROOT, changed: ["src/new.ts"], files, related: [], inputs };
    type Plan = { picked: string[]; unrunStructure: Found[] };
    const dear = planTests({ ...options, durations: { [file]: STRUCTURE_SECS + 1 } }) as Plan;
    expect(dear.picked).not.toContain(file);
    expect(dear.unrunStructure.filter((g) => g.file === file)).toEqual([
      expect.objectContaining({ secs: STRUCTURE_SECS + 1 }),
    ]);
    const now = planTests(options) as Plan;
    const said = new Set(now.unrunStructure.map((g) => g.file));
    for (const g of structureTests(
      ROOT,
      options.changed,
      files,
      readDurations(ROOT, inputs),
      inputs,
      Infinity,
    ) as Found[])
      expect(now.picked.includes(g.file) !== said.has(g.file), g.file).toBe(true);
    const text = inputs.text("scripts/check-quick.mjs") as string;
    expect(text).toContain("unrunStructure.map(");
  }, 30_000);

  it("only adds: no other pick leaves, and a change under every tree still runs them all", () => {
    const wide = ["src/lint.ts", "test/a.test.ts", "scripts/a.mjs", "eval/a.ts", "packages/mcp/src/server.ts"];
    for (const changed of [["src/ir.ts", "src/elements/door.ts"], wide]) {
      const related = nearest(changed.filter((f) => files.includes(f)));
      const options = { ROOT, changed, files, related, inputs };
      const now = planTests(options) as { picked: string[]; extras: Pick[] };
      const before = planTests({ ...options, structureSecs: -1 }) as { picked: string[]; extras: Pick[] };
      expect(before.extras.filter((e) => e.rule === "structureTests")).toEqual([]);
      expect(before.picked.filter((f) => !now.picked.includes(f))).toEqual([]);
      expect(new Set(now.picked).size).toBe(now.picked.length);
      const all = files_(structure(changed, readDurations(ROOT, inputs)));
      expect(all.length).toBeGreaterThan(20);
      expect(all.filter((f) => !now.picked.includes(f))).toEqual([]);
    }
  }, 30_000);
});

describe("namedTests", () => {
  it("a rule module wakes the test named after it", () => {
    expect(files_(namedTests(["src/lint/rules/room-contents.ts"], files))).toContain("test/lint-room-contents.test.ts");
  });

  it("skips a stem that names a family, a generic one and a short one", () => {
    expect(namedTests(["src/lint.ts"], files)).toEqual([]);
    expect(namedTests(["src/lint/rules/index.ts", "src/types.ts", "src/a.ts"], files)).toEqual([]);
  });

  it("matches a whole hyphen-delimited run, not a substring", () => {
    const fake = [
      "test/lint-room-contents.test.ts",
      "test/lint-room-contents-extra.test.ts",
      "test/subroom-contents.test.ts",
    ];
    expect(files_(namedTests(["src/room-contents.ts"], fake)).sort()).toEqual([
      "test/lint-room-contents-extra.test.ts",
      "test/lint-room-contents.test.ts",
    ]);
  });

  it("never names a test file for itself", () => {
    expect(namedTests(["test/lint-room-contents.test.ts"], files)).toEqual([]);
  });

  describe("caps", () => {
    const fake = ["a", "b", "c", "d", "e", "f"].map((n) => `test/widget-${n}.test.ts`);
    const durations: Record<string, number> = {
      "test/widget-a.test.ts": 4,
      "test/widget-b.test.ts": 1,
      "test/widget-c.test.ts": 5,
      "test/widget-d.test.ts": 2,
      "test/widget-e.test.ts": 3,
      "test/widget-f.test.ts": 9,
    };

    it("takes the cheapest first, at most 5 files", () => {
      const got = files_(namedTests(["src/widget.ts"], fake, durations, 5, 100));
      expect(got).toEqual(["b", "d", "e", "a", "c"].map((n) => `test/widget-${n}.test.ts`));
    });

    it("stops at the seconds it is given", () => {
      const got = namedTests(["src/widget.ts"], fake, durations, 5, 6) as Pick[];
      expect(files_(got)).toEqual(["b", "d", "e"].map((n) => `test/widget-${n}.test.ts`)); // 1 + 2 + 3, `a` (4) no longer fits
    });

    it("costs a test with no record at the median of the record", () => {
      expect(medianSecs({ x: 1, y: 2, z: 30 })).toBe(2);
      const got = namedTests(["src/widget.ts"], fake, {
        "test/widget-a.test.ts": 1,
        "test/widget-b.test.ts": 3,
      }) as Pick[];
      expect(got.find((g) => g.file === "test/widget-c.test.ts")?.secs).toBe(3);
    });

    it("defaults to 5 files and 50 seconds", () => {
      expect(NAMED_MAX_SECS).toBe(50);
      const heavy = Object.fromEntries(fake.map((f) => [f, 12]));
      expect(namedTests(["src/widget.ts"], fake, heavy)).toHaveLength(4); // 12 x 4 = 48; a fifth (60) does not fit
      const light = Object.fromEntries(fake.map((f) => [f, 0.1]));
      expect(namedTests(["src/widget.ts"], fake, light)).toHaveLength(5);
    });
  });
});

describe("handTests: the expectations written by hand (RM9.573)", () => {
  type Hand = Pick & { secs: number; own: boolean; pinned: boolean };
  const names = (l: { file: string }[]) => l.map((g) => g.file);

  it("reads a stem in a test's name whole, with a plural on either side: the name, its start, any run", () => {
    expect(stemRank("test/repair.test.ts", "repair")).toBe(0);
    expect(stemRank("test/doors.test.ts", "door")).toBe(0);
    expect(stemRank("test/door-corner.test.ts", "doors")).toBe(1);
    expect(stemRank("packages/archlang-3d/test/flat-roof.test.ts", "roof")).toBe(2);
    expect(stemRank("test/outdoor.test.ts", "door")).toBe(3);
  });

  describe("on a temp tree", () => {
    let dir: string;
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    const pathOf = (name: string) => `test/${name}.test.ts`;
    const put = (name: string, text = "expect(1).toBe(1);") => {
      const f = pathOf(name);
      writeFileSync(join(dir, f), text);
      return f;
    };
    const doors = pathOf("doors");
    const corner = pathOf("door-corner");
    const lint = pathOf("lint-door");
    const roof = pathOf("roof");
    const far = pathOf("door-far");
    const pinned = pathOf("lint-door-pinned");
    const snap = pathOf("caption-page");
    const inline = pathOf("words");
    const all = [doors, corner, lint, roof, far, pinned, snap, inline];
    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), "gate-hand-"));
      mkdirSync(join(dir, "test"));
      for (const f of [doors, corner, lint, roof, far]) writeFileSync(join(dir, f), "expect(1).toBe(1);");
      // Written so this file does not read as a snapshot test itself.
      const matcher = ["toMatch", "Snapshot"].join("");
      writeFileSync(join(dir, pinned), `expect(h).toBe("${"a".repeat(64)}");`);
      writeFileSync(join(dir, snap), `expect(svg).${matcher}();`);
      writeFileSync(join(dir, inline), `expect(() => f()).${matcher.replace("Match", "ThrowErrorMatchingInline")}();`);
    });
    const reached = all.filter((f) => f !== far);
    const secs = { [doors]: 9, [corner]: 5, [lint]: 1, [roof]: 2, [snap]: 1, [inline]: 2 };
    const hand = (changed: string[], related = reached): Hand[] => handTests(dir, changed, all, related, secs);

    it("takes the nearest name first and gives each module and the snapshots a turn", () => {
      expect(names(hand(["src/elements/door.ts"]))).toEqual([doors, snap, corner, inline, lint, pinned]);
      expect(names(hand(["src/elements/door.ts", "src/elements/roof.ts"]))).toEqual([
        doors,
        roof,
        snap,
        corner,
        inline,
        lint,
        pinned,
      ]);
    });

    it("a test that opens a changed module by its path counts whatever its name, an import or a data path does not", () => {
      const opens = put("smoke-text", `readFileSync(new URL("../scripts/smoke.mjs", import.meta.url));`);
      const rooted = put("smoke-root", `readFileSync(join(ROOT, "scripts/smoke.mjs"));`);
      const imports = put("smoke-import", `import { x } from "../scripts/smoke.mjs";`);
      const data = put("smoke-data", `import "../scripts/gate-select.mjs"; pick("scripts/smoke.mjs");`);
      const got = handTests(dir, ["scripts/smoke.mjs"], [opens, rooted, imports, data], [], {}) as Hand[];
      expect(names(got)).toEqual([rooted, opens]);
      expect(got[0]?.why).toBe("opens scripts/smoke.mjs");
    });

    it("leaves out a test the change does not reach, and names one that holds a 64-hex pin for digest:preview", () => {
      const got = hand(["src/elements/door.ts"]);
      expect(names(got)).not.toContain(far);
      expect(got.filter((g) => g.pinned).map((g) => [g.file, g.own])).toEqual([[pinned, false]]);
      // When it is all a module has, it is the module's own test.
      const last = handTests(dir, ["src/elements/door.ts"], [pinned], [pinned], secs) as Hand[];
      expect(last.map((g) => g.own)).toEqual([true]);
    });

    it("a test that reads its digests from a shared table is pinned too; one that only builds a table is not", () => {
      // Joined, so this file does not read as importing a table.
      const from = (m: string) => `import { T } from "${["..", m].join("/")}.js";`;
      const table = put("lint-door-table", from("test/corpus-digests/whole"));
      const first = put("lint-door-first", from("test/byte-identity-baseline"));
      const plain = put("lint-door-plain", `${from("test/helpers/digest-table")} // corpus-digests/whole.js`);
      const three = [table, first, plain];
      const got = handTests(dir, ["src/elements/door.ts"], [corner, ...three], [corner, ...three], secs) as Hand[];
      expect(got.map((g) => [g.file, g.pinned])).toEqual([
        [corner, false],
        [plain, false],
        [first, true],
        [table, true],
      ]);
    });

    it("each module's own tests run whatever the others take: the nearest at any cost, then OWN_SECS of its name", () => {
      const own = (d: Record<string, number>, changed = ["src/elements/door.ts"]) =>
        names((handTests(dir, changed, all, reached, d) as Hand[]).filter((g) => g.own));
      expect(own(secs)).toEqual([doors, corner]);
      expect(own({ ...secs, [doors]: 500 })).toEqual([doors]);
      expect(own({ ...secs, [doors]: OWN_SECS - 4 })).toEqual([doors]);
      expect(own({ ...secs, [doors]: OWN_SECS - 5 })).toEqual([doors, corner]);
      expect(own(secs, ["src/elements/door.ts", "src/roof.ts"]).sort()).toEqual([corner, doors, roof]);
      // A name only inside the test's is still the nearest there is.
      expect(names((handTests(dir, ["src/door.ts"], [lint], [lint], secs) as Hand[]).filter((g) => g.own))).toEqual([
        lint,
      ]);
    });

    it("names, last, the tests that import a changed module's export; a name everyone imports is a family", () => {
      mkdirSync(join(dir, "src"), { recursive: true });
      writeFileSync(
        join(dir, "src", "wire.ts"),
        "export function pull() {}\nconst a = 1;\nexport { a as cord };\nexport * from './x.js';\n",
      );
      // Joined, so this file does not read as importing the core.
      const core = ["..", "src", "index.js"].join("/");
      const use = (n: string, what: string) => put(n, `import { ${what} } from "${core}";`);
      const calls = [use("calls-pull", "pull as p, type Q"), use("calls-cord", "Z, cord")];
      const not = [
        use("calls-type", "type pull"),
        use("calls-a", "a"),
        put("calls-far", `import { pull } from "far";`),
      ];
      const got = (tests: string[]) => names(handTests(dir, ["src/wire.ts"], tests, tests, {}) as Hand[]).sort();
      expect(got([...calls, ...not])).toEqual([...calls].sort());
      const crowd = Array.from({ length: CALLERS_MAX }, (_, i) => use(`crowd-${i}`, "pull"));
      expect(got(crowd)).toHaveLength(CALLERS_MAX);
      expect(got([...crowd, calls[0] as string])).toEqual([]);
    });

    it("wakes nothing for a test, a page, or a name every folder has beyond the snapshots", () => {
      expect(hand(["test/doors.test.ts", "docs/door.md"])).toEqual([]);
      expect(names(hand(["src/index.ts"]))).toEqual([snap, inline]);
    });

    it("planTests spends its own budget last, moves no other pick, and names what did not fit", () => {
      copyGate(dir);
      const files = [...ALWAYS_GUARDS, ...all];
      const plan = (handSecs: number) =>
        planTests({
          ROOT: dir,
          changed: ["src/elements/door.ts"],
          files,
          related: [roof, ...reached],
          max: 1,
          handSecs,
          durations: secs,
        }) as { extras: Pick[]; picked: string[]; unrun: Hand[] };
      const hands = (p: { extras: Pick[] }) => names(p.extras.filter((e) => e.rule === "handTests"));
      const none = plan(0);
      // The module's own tests need no budget.
      expect(hands(none)).toEqual([doors, corner]);
      expect(names(none.unrun)).toEqual([snap, inline, lint, pinned]);
      // `doors` (9) and `snap` (1) spend ten of eleven; `corner` (5) runs anyway and leaves the last to `lint` (1).
      const some = plan(11);
      expect(hands(some)).toEqual([doors, snap, corner, lint]);
      expect(names(some.unrun)).toEqual([inline, pinned]);
      expect(some.picked.filter((f) => !hands(some).includes(f))).toEqual(
        none.picked.filter((f) => !hands(none).includes(f)),
      );
      expect(names(plan(1000).unrun)).toEqual([pinned]);
    }, 30_000);
  });

  const planOf = (changed: string[]) => {
    const p = planTests({ ROOT, changed, files, related: nearest(changed), inputs });
    return p as { picked: string[]; unrun: Hand[]; unrunSamples: Pick[] };
  };
  /** A real change that went red outside the session: `run` are in the plan, `said` at least named as not run. */
  it.each<[string, string[], { run: string[]; said?: string[] | RegExp }]>([
    [
      "#2405",
      ["src/elements/door.ts", "src/elements/window.ts", "src/elements/opening.ts", "src/fixable-codes.ts"],
      { run: ["test/doors.test.ts", "test/window-opening-fix-charge.test.ts", "test/fixable-codes.test.ts"] },
    ],
    [
      "a families law helper",
      ["test/helpers/new-families-law.ts"],
      { run: ["test/new-families-byte-identity.test.ts"] },
    ],
    // The six a reviewer found by reading on 2026-12-25.
    ["a new import in ir.ts", ["src/ir.ts"], { run: ["test/compile-path-intent.test.ts"] }],
    ["a new ADR", ["docs/adr/9999-not-written-yet.md"], { run: ["test/docs-page-meta.test.ts"] }],
    ["a grammar line", ["scripts/gen-llm-spec.ts"], { run: ["test/spec-forms.test.ts"] }],
    [
      "a sentence of capabilities.md",
      ["packages/mcp/capabilities.md"],
      { run: ["packages/mcp/test/lockstep.test.ts"] },
    ],
    ["smoke.mjs", ["scripts/smoke.mjs"], { run: ["packages/mcp-worker/test/smoke.test.ts"] }],
    [
      "an unknown lint profile",
      ["src/lint.ts"],
      { run: ["test/lint-profiles.test.ts"], said: ["test/nav-grid-scale.test.ts"] },
    ],
    // The four of the integration branch 192bbca6c.
    [
      "impact.ts",
      ["src/impact.ts"],
      {
        run: ["test/impact-renumbered.test.ts"],
        said: ["test/id-deltas.test.ts", "test/lock.test.ts", "test/lock-wall-words.test.ts"],
      },
    ],
    // A test with a pin of its own beside its hand-written rows.
    [
      "room.ts",
      ["src/elements/room.ts"],
      { run: ["test/room-datums.test.ts"], said: ["test/rectilinear-rooms.test.ts"] },
    ],
    [
      "#2408",
      ["src/elements/door.ts", "src/site.ts"],
      { run: ["test/doors.test.ts"], said: ["test/unreachable-dead-end-door.test.ts"] },
    ],
    [
      "RM7.1",
      ["src/backends/svg.ts", "src/describe/caption.ts", "src/scene-build.ts"],
      { run: ["test/accessible-svg.test.ts", "test/acc-metadata.test.ts", "playground/test/embed-caption.test.ts"] },
    ],
    [
      "repair.ts",
      ["src/repair.ts", "src/lint/rules/room-contents.ts", "src/geometry/joinery.ts"],
      {
        run: ["test/repair.test.ts"],
        said: /^test\/(?:.*-)?repair(?:-.*)?\.test\.ts$/,
      },
    ],
  ])(
    "%s: the tests it reddened run, or are named",
    (_name, changed, { run, said = [] }) => {
      expect(run.length).toBeGreaterThan(0);
      const p = planOf(changed);
      expect(run.filter((f) => !p.picked.includes(f))).toEqual([]);
      const heard = new Set([...p.picked, ...names(p.unrun), ...names(p.unrunSamples)]);
      const expected = said instanceof RegExp ? files.filter((f) => said.test(f)) : said;
      if (said instanceof RegExp) expect(expected.length).toBeGreaterThan(0);
      expect(expected.filter((f) => !heard.has(f))).toEqual([]);
    },
    30_000,
  );

  it("in a change as wide as an integration branch, every module still runs a test of its own name", () => {
    const modules = files.filter((f) => /^src\/.*\.ts$/.test(f));
    const changed = [...new Set(["src/impact.ts", ...modules.filter((_, i) => i % 4 === 0)])];
    const p = planOf(changed);
    const reach = nearest(changed) as string[];
    const starved: string[] = [];
    let judged = 0;
    for (const f of changed) {
      const stem = (f.split("/").pop() as string).replace(/\.ts$/, "");
      if (["index", "types", "util", "utils", "helpers", "main", "constants", "common", "shared"].includes(stem))
        continue;
      const best = Math.min(3, ...reach.map((t) => stemRank(t, stem)));
      if (best === 3) continue;
      judged++;
      if (!p.picked.some((t) => stemRank(t, stem) < 3)) starved.push(f);
    }
    expect(judged).toBeGreaterThan(50);
    expect(starved).toEqual([]);
    expect(p.picked).toContain("test/impact-renumbered.test.ts");
  }, 60_000);

  let digestTree: ReturnType<typeof readTree>;
  const realDigests = () => (digestTree ??= readTree(ROOT));

  it("a test named for digest:preview is one it runs", () => {
    const digests = new Set(files_(digestFiles(realDigests())));
    const pinned = planOf(["src/elements/room.ts", "src/identity.ts"]).unrun.filter((g) => g.pinned);
    expect(pinned.length).toBeGreaterThan(10);
    expect(names(pinned).filter((f) => !digests.has(f))).toEqual([]);
  }, 60_000);

  it("every test that reads a shared digest table counts as pinned, and digest:preview runs every one that does", () => {
    const tree = realDigests();
    const digests = new Set([...files_(digestFiles(tree)), ...Object.keys(EXCLUDED)]);
    const pinned = tree.files.filter((f) => f.endsWith(".test.ts") && pinsDigest(tree.text.get(f)));
    expect(pinned.filter((f) => !digests.has(f))).toEqual([]);
    // No digest of their own in their text: the shared table is the only sign.
    const rows = pinned.filter((f) => !/\b[0-9a-f]{64}\b/.test(tree.text.get(f) as string));
    expect(rows).toEqual(
      expect.arrayContaining(["test/garage-byte-identity.test.ts", "test/route-byte-identity.test.ts"]),
    );
  }, 30_000);

  it("keeps its budget: a raise is a decision about how long the gate takes", () => {
    expect([HAND_SECS, OWN_SECS]).toEqual([60, 15]);
  });
});

describe("corpusPins", () => {
  const guards = [
    { file: "test/a.test.ts", pins: true },
    { file: "test/b.test.ts", pins: true },
    { file: "test/c.test.ts", pins: false },
    { file: "test/d.test.ts", pins: true },
    { file: "test/e.test.ts", pins: true },
  ];
  const durations = { "test/a.test.ts": 30, "test/b.test.ts": 1, "test/c.test.ts": 0.1, "test/d.test.ts": 10 };

  it("takes the reachable pins, cheapest first, within the budget; a test with no record costs the default", () => {
    const related = ["test/a.test.ts", "test/b.test.ts", "test/c.test.ts", "test/d.test.ts", "test/e.test.ts"];
    expect(files_(corpusPins(guards, related, 20, durations))).toEqual([
      "test/b.test.ts",
      "test/e.test.ts",
      "test/d.test.ts",
    ]); // 1 + 3 + 10, `a` (30) does not fit
  });

  it("skips what the change does not reach, and what does not pin", () => {
    expect(files_(corpusPins(guards, ["test/b.test.ts", "test/c.test.ts"], 100, durations))).toEqual([
      "test/b.test.ts",
    ]);
  });

  it("keeps looking past a test too dear for what is left", () => {
    expect(files_(corpusPins(guards, ["test/a.test.ts", "test/b.test.ts"], 5, durations))).toEqual(["test/b.test.ts"]);
  });

  const surfaces = [
    "test/keep-digests.test.ts",
    "test/nav-grid-residual.test.ts",
    "packages/archlang-3d/test/browser-safety.test.ts",
    "test/block-stair-frames.test.ts",
    "test/plan-json-dropped.test.ts",
  ];
  let cheap: { file: string; pins: boolean }[];
  let prices: Record<string, number>;
  beforeAll(() => {
    cheap = Array.from({ length: 4000 }, (_, i) => ({ file: `test/cheap-${i}.test.ts`, pins: true }));
    prices = Object.fromEntries(cheap.map(({ file }) => [file, 0.1]));
  });
  for (const file of surfaces) {
    it(`keeps ${file} ahead of cheaper pins, only when reached and within budget`, () => {
      const all = [...cheap, { file, pins: true }];
      const related = all.map((g) => g.file);
      const table = { ...prices, [file]: 4 };
      expect(files_(corpusPins(all, related, 4, table))).toEqual([file]);
      expect(files_(corpusPins(all, related, 3.9, table))).not.toContain(file);
      expect(files_(corpusPins(all, related.slice(0, -1), 4, table))).not.toContain(file);
      expect(files_(corpusPins(all, related, 4.1, table))).toEqual([file, cheap[0]!.file]);
    });
  }

  it("the real lint change reaches each surface and the clause-order change reaches its law", () => {
    const guards = scanningGuards(ROOT, ["examples"], files, undefined, undefined, inputs);
    const pins = new Set(files_(guards.filter((g: { pins: boolean }) => g.pins)));
    for (const file of PIN_SURFACES.keys()) expect(pins.has(file), file).toBe(true);
    const related = nearest(["src/lint.ts"]);
    const cost = Object.fromEntries(surfaces.map((file) => [file, 4]));
    const got = corpusPins([...guards, ...cheap], [...related, ...Object.keys(prices)], PIN_SECS, {
      ...prices,
      ...cost,
    });
    expect(files_(got)).toEqual(expect.arrayContaining(surfaces));
    const clause = "test/clause-order-byte-identity.test.ts";
    const named = (s: number) => files_(namedTests(["src/clause-order.ts"], files, { [clause]: s }));
    expect(named(NAMED_MAX_SECS)).toContain(clause);
    expect(named(NAMED_MAX_SECS + 0.1)).not.toContain(clause);
  }, 30_000);

  it("finds keep-digests among the example pins of the real tree", () => {
    const keep = scanningGuards(ROOT, ["examples"], files, undefined, undefined, inputs).filter(
      (g: { file: string }) => g.file === "test/keep-digests.test.ts",
    );
    expect(keep).toHaveLength(1);
    expect(keep[0].pins).toBe(true);
  }, 30_000);
});

describe("nodeMeets, and the playground's own range (RM9.602)", () => {
  it("compares ^ within its major and >= by every number; a form it does not read counts as met", () => {
    const range = "^20.19.0 || >=22.12.0";
    for (const v of ["v20.19.0", "v20.20.1", "v22.12.0", "v22.24.0", "v24.0.0"])
      expect(nodeMeets(v, range), v).toBe(true);
    for (const v of ["v18.20.8", "v20.18.9", "v21.9.0", "v22.11.9"]) expect(nodeMeets(v, range), v).toBe(false);
    expect(nodeMeets("v18.0.0", "20.x")).toBe(true);
  });

  it("reads this repository's lockfile: Node 18 cannot build the playground, Node 24 can; no lockfile, no verdict", () => {
    expect(playgroundNodeMissing(ROOT, "v18.20.8")).toMatch(/^\^?\d+/);
    expect(playgroundNodeMissing(ROOT, "v24.0.0")).toBeUndefined();
    expect(playgroundNodeMissing(join(ROOT, "docs"), "v18.20.8")).toBeUndefined();
  });
});

describe("pins3d: the 3D package's pins, for a change to the core's geometry (RM9.602)", () => {
  type Pins = { take: Pick[]; cut: Pick[] };
  const of = (
    changed: string[],
    durations: Record<string, number> = {},
    held = new Set<string>(),
    secs = PINS_3D_SECS,
  ) => pins3d(ROOT, changed, files, durations, held, secs, [], inputs) as Pins;
  const JOINERY = "src/geometry/joinery.ts";
  const at = (n: string) => `packages/archlang-3d/test/${n}.test.ts`;

  it("finds every test of the package that holds a digest, itself or through pins.ts, and no other", () => {
    const { take, cut } = of([JOINERY], {}, new Set(), Infinity);
    expect(cut).toEqual([]);
    // The same set another way: a digest in the text, or an import of the table of them.
    const want = files.filter(
      (f) =>
        /^packages\/archlang-3d\/test\/[^/]+\.test\.ts$/.test(f) &&
        /\b[0-9a-f]{64}\b|from "\.\/pins\.js"/.test(readFileSync(join(ROOT, f), "utf8")),
    );
    expect(want.length).toBeGreaterThan(12);
    expect(files_(take).sort()).toEqual(want.sort());
    for (const n of ["site-ground", "outdoor-steps", "roof-plan-drawing"]) expect(files_(take)).toContain(at(n));
    expect(take.find((g) => g.file === at("site-ground"))?.why).toBe(`pins 3D geometry via pins.ts (${JOINERY})`);
  }, 30_000);

  it("wakes for the resolver and what the package calls, not for a lint rule, a back end, a test or a page", () => {
    for (const f of [
      JOINERY,
      "src/wall-join.ts",
      "src/elements/stair.ts",
      "src/resolve-plan.ts",
      "src/analyze/roof-valleys.ts",
      "src/analyze/carried-roof.ts",
      "src/lint/shaft-climbs.ts",
    ]) {
      const { take, cut } = of([f]);
      expect(take.length, f).toBeGreaterThan(5);
      expect(files_([...take, ...cut]), f).toContain(at("roof-polygon-identity"));
    }
    expect(
      of(["src/lint/rules/doors.ts", "src/backends/svg.ts", "src/cli/run.ts", at("glb"), "docs/testing.md"]),
    ).toEqual({ take: [], cut: [] });
  }, 30_000);

  it("takes the cheapest within its seconds, names the rest, and pays nothing for one that runs already", () => {
    const secs = Object.fromEntries(files.map((f) => [f, 50]));
    Object.assign(secs, { [at("glb")]: 1, [at("site-ground")]: 2, [at("mesh")]: 3, [at("drawing")]: 60 });
    const r = of([JOINERY], secs, new Set(), 6);
    expect(files_(r.take)).toEqual([at("glb"), at("site-ground"), at("mesh")]);
    expect(files_(r.cut).at(-1)).toBe(at("drawing"));
    const held = of([JOINERY], secs, new Set([at("glb")]), 5);
    expect(files_(held.take)).toEqual([at("site-ground"), at("mesh")]);
    expect(files_(held.cut)).not.toContain(at("glb"));
  }, 30_000);

  it("a change to the package's own src/ takes the pins that import it, and names the rest (RM9.629)", () => {
    const plan = (changed: string[], pins3dSecs = PINS_3D_SECS) =>
      planTests({ ROOT, changed, files, related: nearest(changed), pins3dSecs, inputs }) as {
        extras: Pick[];
        picked: string[];
        unrun3d: Pick[];
      };
    const holders = files_(of([JOINERY], {}, new Set(), Infinity).take);
    // The round walls' cuts #2512 changed, and a module of the mesh.
    for (const f of ["packages/archlang-3d/src/walls/ownership.ts", "packages/archlang-3d/src/mesh/openings.ts"]) {
      expect(files, f).toContain(f);
      const p = plan([f]);
      expect(p.picked, f).toContain(at("site-ground"));
      // Each pin holder that imports the module runs or is named, never neither.
      const reached = nearest([f]);
      const want = holders.filter((h) => reached.includes(h));
      expect(want.length, f).toBeGreaterThan(5);
      expect(
        want.filter((h) => !p.picked.includes(h) && !files_(p.unrun3d).includes(h)),
        f,
      ).toEqual([]);
      const none = plan([f], 0);
      expect(none.extras.some((e) => e.rule === "pins3d")).toBe(false);
      for (const g of none.picked) expect(p.picked, g).toContain(g);
    }
    // One holder imports the command line's own module; the shape's pins do not.
    const cli = ["packages/archlang-3d/src/cli/run.ts"];
    expect(plan(cli).picked).not.toContain(at("site-ground"));
    expect(plan([at("curves"), "packages/archlang-3d/README.md"]).extras.some((e) => e.rule === "pins3d")).toBe(false);
  }, 60_000);

  it("planTests adds them beyond --max, moves no other pick, and names each one left out once", () => {
    const run = (pins3dSecs: number) =>
      planTests({ ROOT, changed: [JOINERY], files, related: nearest([JOINERY]), max: 3, pins3dSecs, inputs }) as {
        extras: Pick[];
        picked: string[];
        unrun: Pick[];
        unrun3d: Pick[];
      };
    const none = run(0);
    const all = run(PINS_3D_SECS);
    const three = all.extras.filter((e) => e.rule === "pins3d");
    expect(three.length).toBeGreaterThan(5);
    expect(none.extras.some((e) => e.rule === "pins3d")).toBe(false);
    for (const n of ["site-ground", "outdoor-steps", "roof-plan-drawing"]) {
      expect(all.picked, n).toContain(at(n));
      // Without the rule nothing runs it.
      expect(none.picked, n).not.toContain(at(n));
      expect(files_(none.unrun3d), n).toContain(at(n));
    }
    for (const f of none.picked) expect(all.picked, f).toContain(f);
    for (const p of [none, all]) {
      expect(p.unrun3d.filter((g) => p.picked.includes(g.file))).toEqual([]);
      expect(files_(p.unrun).filter((f) => files_(p.unrun3d).includes(f))).toEqual([]);
    }
  }, 60_000);

  it("keeps its budget: a raise is a decision about how long the gate takes", () => {
    expect(PINS_3D_SECS).toBe(100);
  });

  it("a table refresh reports each calibrated 3D pin the budget would cut, by name (BUDGET_PICKS)", () => {
    expect(BUDGET_PICKS.pins3dFrom).toBe(JOINERY);
    expect(BUDGET_PICKS.pins3d).toEqual(
      ["mesh", "outdoor-steps", "replay", "roof-plan-drawing", "site-ground", "slab-cut"].map(at),
    );
    // Only the 3D rule has anything to pick from in this list of files.
    const some = files.filter((f) => f.startsWith("packages/archlang-3d/"));
    const missed = (table: Record<string, number>): string[] =>
      budgetMisses({ ROOT, files: some, durations: table, related: [], exampleGuards: [] }).filter((m: string) =>
        m.includes("3D pin"),
      );
    const cheap = Object.fromEntries(some.map((f) => [f, 1]));
    expect(missed(cheap)).toEqual([]);
    expect(missed({ ...cheap, [at("site-ground")]: 80 })).toEqual([
      `x1.3: ${at("site-ground")}, a 3D pin a ${JOINERY} change can move, no longer fits PINS_3D_SECS (100 s)`,
    ]);
  }, 30_000);
});

describe("scanningGuards (moved from check-quick.mjs, behaviour unchanged)", () => {
  let dir = "";
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "gate-select-"));
    mkdirSync(join(dir, "test", "helpers"), { recursive: true });
    writeFileSync(
      join(dir, "test", "helpers", "corpus.ts"),
      `import { opendirSync } from "node:fs";\nexport const all = () => opendirSync("examples");\n`,
    );
    writeFileSync(
      join(dir, "test", "plain.test.ts"),
      `import { all } from "./helpers/corpus";\nit("x", () => all());\n`,
    );
    writeFileSync(
      join(dir, "test", "pinned.test.ts"),
      `import { all } from "./helpers/corpus";\nit("x", () => { all(); createHash("md5"); });\n`,
    );
    writeFileSync(join(dir, "test", "other.test.ts"), `it("x", () => 1);\n`);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("finds a test through the helper it imports; pinning tests come first", () => {
    const files = ["test/helpers/corpus.ts", "test/plain.test.ts", "test/pinned.test.ts", "test/other.test.ts"];
    const got = scanningGuards(dir, ["examples"], files) as { file: string; why: string; pins: boolean }[];
    expect(got.map((g) => g.file)).toEqual(["test/pinned.test.ts", "test/plain.test.ts"]);
    expect(got[0]?.why).toBe("lists examples/ via test/helpers/corpus.ts, pins its output");
    expect(got[1]?.why).toBe("lists examples/ via test/helpers/corpus.ts");
  });
});

describe("planTests: what the gate runs for a change set", () => {
  const plan = (changed: string[], related: string[], extra: Record<string, unknown> = {}) =>
    planTests({ ROOT, changed, files, related, inputs: extra.ROOT ? undefined : inputs, ...extra }) as {
      own: string[];
      extras: Pick[];
      picked: string[];
      total: number;
    };

  describe("integration regressions (RM9.817)", () => {
    const { api, reader, author, corpus, law } = integrationFiles;

    function expectCoverage(p: { picked: string[]; unrunRegressions: string[] }) {
      const accounted = [...p.picked, ...p.unrunRegressions];
      for (const file of [reader, author, corpus, law])
        expect(
          accounted.filter((f) => f === file),
          file,
        ).toHaveLength(1);
    }

    it("retains the eight original source triggers and all five test files", () => {
      expect(WALK_OR_DIMENSION.size).toBeGreaterThanOrEqual(8);
      for (const file of Object.values(integrationFiles)) expect(files).toContain(file);
    });

    it.each([...WALK_OR_DIMENSION] as string[])(
      "accounts for all four suites on a single change to %s",
      (file) => {
        expect(files).toContain(file);
        expect(existsSync(join(ROOT, file))).toBe(true);
        const changed = [file];
        const related = nearest(changed);
        expect(related).toEqual(expect.arrayContaining([reader, author, corpus, law]));
        expectCoverage(planTests({ ROOT, files, inputs, changed, related }));
      },
      10_000,
    );

    it("replays RM9.755 and accounts for all four suites beyond the ordinary slots", () => {
      // git diff --name-only bba2df36a c74749067. CI checkouts need no branch history.
      const added = "test/walk-thresholds.test.ts";
      // Keep the diff as data. Quoted doc paths would make this test a reader in nearestTests.
      const changed = `CHANGELOG.md
docs/agents/module-map.md
docs/analysis.md
src/analyze/circulation.ts
src/analyze/egress-walk.ts
src/analyze/nav-grid.ts
src/analyze/storey-walk.ts
src/diff.ts
src/lint/rules/circulation-facts.ts
test/INDEX.md
test/corpus-digests/whole.ts
test/door-landing-byte-identity.test.ts
test/keep-byte-identity-baseline.ts
test/legend-all-byte-identity.test.ts
test/load-bearing-byte-identity.test.ts
test/main-entrance.test.ts
${added}`.split("\n");
      const p = planTests({ ROOT, files, inputs, changed, added, related: nearest(changed) });
      expect(p.picked).toContain(added);
      expectCoverage(p);
    }, 10_000);

    it.each([
      { changed: ["src/analyze/circulation.ts"], expected: reader },
      { changed: ["src/index.ts", "src/lint.ts"], expected: api },
    ])(
      "keeps every real-tree pick when adding the regression pass for $changed",
      ({ changed, expected }) => {
        const options = { ROOT, files, inputs, changed, related: nearest(changed) };
        const before = planTests({ ...options, includeRegressions: false });
        const after = planTests(options);
        const selected = new Set<string>(after.picked);
        expect(before.picked.length).toBeGreaterThan(20);
        expect(before.unrunRegressions).toEqual([]);
        expect(before.picked.filter((file: string) => !selected.has(file))).toEqual([]);
        expect(selected.size).toBe(after.picked.length);
        expect(selected.has(expected)).toBe(true);
        expectCoverage(after);
      },
      10_000,
    );

    it("charges module-owned tests before adding a reader and keeps the API check outside the limit", () => {
      const index = "test/index-values.test.ts";
      const own = "test/dim-stagger.test.ts";
      const snap = "test/snapshot.test.ts";
      const near = "test/doors.test.ts";
      const related = [near, own, snap, index, api, reader, author, corpus, law];
      const pick = (handSecs: number) =>
        planTests({
          ROOT,
          inputs,
          changed: ["src/elements/dim.ts", "src/index.ts"],
          files: [...ALWAYS_GUARDS, ...related],
          related,
          max: 1,
          pinSecs: 0,
          handSecs,
          durations: { [own]: 3, [snap]: 3.1, [api]: 27, [reader]: 2.1, [author]: 70, [corpus]: 70, [law]: 70 },
        });

      // The module's own 3 s plus the snapshot's 3.1 s leave room for the 2.1 s
      // reader at exactly 8.2 s. The export inventory still runs with no room.
      for (const seconds of [7.4, 8.1, 8.2]) {
        const p = pick(seconds);
        expect(p.picked).toEqual(expect.arrayContaining([own, snap, api]));
        expect(p.picked.includes(reader)).toBe(seconds === 8.2);
        expect(p.unrunRegressions.includes(reader)).toBe(seconds < 8.2);
        expect(files_(p.unrun)).not.toContain(api);
        expectCoverage(p);
      }
      const none = pick(0);
      expect(none.picked).toContain(api);
      expect(none.unrunRegressions).toEqual([corpus, law, author, reader]);
    });

    it("prices the room-clear law alongside authoring and respects slower recorded times", () => {
      const pick = (handSecs: number, durations: Record<string, number> = { [author]: 10.9 }) =>
        planTests({
          ROOT,
          inputs,
          files: [...ALWAYS_GUARDS, author, law],
          changed: ["src/analyze/egress-walk.ts"],
          related: [author, law],
          max: 0,
          pinSecs: 0,
          handSecs,
          durations,
        });
      expect(pick(11.1).unrunRegressions).toEqual([law, author]);
      const exact = pick(11.2);
      expect(exact.picked).toContain(law);
      expect(exact.unrunRegressions).toEqual([author]);
      expect(pick(24.5).unrunRegressions).toEqual([author]);
      expect(pick(24.6).picked).toEqual(expect.arrayContaining([law, author]));
      const slower = pick(13.4, { [law]: 16, [author]: 13.4 });
      expect(slower.picked).toContain(author);
      expect(slower.unrunRegressions).toEqual([law]);
    });

    it("follows a refreshed time down as well as up, and measures only what the table lacks or had wrong", () => {
      const fork = "test/tools-extend-without-fork.test.ts";
      const price = (file: string, recorded?: number) =>
        measuredPrice(file, recorded === undefined ? {} : { [file]: recorded });
      // No record: this machine's measurement, or the ordinary default.
      expect([law, author, fork, reader].map((f) => price(f))).toEqual([11.2, 13.4, 37.9, UNKNOWN_SECS]);
      // The very record each measurement contradicted.
      expect([price(author, 10.9), price(fork, 7.3)]).toEqual([13.4, 37.9]);
      // Any other record wins, whichever way it moved.
      for (const secs of [0.4, 6, 12, 60])
        for (const f of [law, author, fork, reader]) expect(price(f, secs)).toBe(secs);

      const pick = (handSecs: number, durations: Record<string, number>) =>
        planTests({
          ROOT,
          inputs,
          files: [...ALWAYS_GUARDS, author, law],
          changed: ["src/analyze/egress-walk.ts"],
          related: [author, law],
          max: 0,
          pinSecs: 0,
          handSecs,
          durations,
        });
      // Both fit 10 s once the table says they take 4 and 6; at the old minimums neither did.
      expect(pick(10, { [law]: 4, [author]: 6 }).picked).toEqual(expect.arrayContaining([law, author]));
      expect(pick(9.9, { [law]: 4, [author]: 6 }).unrunRegressions).toEqual([author]);
    });

    it("reports the suites reached from a doorway edit outside the extra-run shortlist", () => {
      const changed = ["src/lint/rules/doorway.ts"];
      const related = nearest(changed);
      const p = planTests({ ROOT, inputs, files, changed, related });
      expect(related).toEqual(expect.arrayContaining([reader, author, corpus, law]));
      expectCoverage(p);
    }, 10_000);

    it("skips unrelated paths and removed suites and never lists a selected test as deferred", () => {
      const inventory = [...ALWAYS_GUARDS, api, reader, corpus, law];
      const pick = (changed: string[], gone: string[] = []) =>
        planTests({
          ROOT,
          files: inventory,
          inputs,
          changed,
          gone,
          related: [law, reader, corpus],
          max: 1,
          handSecs: 0,
        });
      const other = pick(["packages/example/src/index.ts", "test/dim.test.ts"]);
      expect(other.picked).toEqual([...ALWAYS_GUARDS, law]);
      expect(other.unrunRegressions).toEqual([]);
      const partial = planTests({
        ROOT,
        files: inventory,
        inputs,
        changed: ["src/analyze/entrance.ts"],
        related: [reader],
        max: 0,
      });
      expect(partial.unrunRegressions).toEqual([reader]);
      const gone = pick(["src/error-catalog/drafting.ts"], [corpus]);
      expect(gone.unrunRegressions).toEqual([reader]);
    });
  });

  it("names the 3D refresh for comment-only source and library edits until the hashes match", async () => {
    await withTmpDir((dir) => {
      copyGate(dir);
      const git = gitIn(dir);
      git("init", "-q");
      const file = "examples/showcase/卧室.arch";
      const library = "examples/showcase/lib/part.arch";
      const other = "examples/other.arch";
      const manifest = "docs-site/public/3d/manifest.json";
      const put = (path: string, text: string) => {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), text);
      };
      const old = 'plan "A" { room at (0,0) size 3000x4000 label "卧室" }';
      const edit = "# comment only\n" + old;
      const refresh = (text: string) => {
        const imports = [{ path: "lib/part.arch", sha256: sha256(text) }];
        put(manifest, JSON.stringify({ assets: [{ source: { path: file, sha256: sha256(text), imports } }] }));
      };
      put("package.json", '{"workspaces":[]}');
      for (const path of [file, library, other]) put(path, old);
      refresh(old);
      git("add", "-A");
      git("commit", "-qm", "base");
      // Only the integration checks need a Git-backed --list. Exercise
      // the other hash transitions directly, without starting Git again.
      put(other, edit);
      expect(assetNote(dir, [other])).toBeUndefined();
      put(file, edit);
      expect(assetNote(dir, [file])).toContain("npm run gen:3d-assets");
      put(library, edit);
      expect(assetNote(dir, [library])).toContain(library);
      const report = execFileSync(process.execPath, ["scripts/check-quick.mjs", "--list", "--base", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      });
      const notes = report
        .trim()
        .split("\n")
        .filter((line) => line.includes("npm run gen:3d-assets"));
      expect(notes).toHaveLength(2);
      expect(notes[0]).toContain(file);
      expect(notes[0]).toContain(library);
      expect(notes[0]).not.toContain(other);
      expect(report.trim().split("\n").at(-2)).toBe(notes[0]);
      refresh(edit);
      expect(assetNote(dir, [file, library, other])).toBeUndefined();
      put(manifest, "<<<<<<< HEAD\n{}\n=======\n{}\n>>>>>>> main\n");
      const bad = spawnSync(process.execPath, ["scripts/check-quick.mjs", "--list", "--base", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      });
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/resolve.*3d\/manifest\.json/i);
      expect(bad.stderr).not.toContain("SyntaxError");
    });
  }, 30_000);

  it("wakes release-compat beyond the cap for a widened public output through type re-exports", () => {
    const dir = mkdtempSync(join(tmpdir(), "gate-public-"));
    const compat = "test/release-compat.test.ts";
    const output = "src/result.ts";
    try {
      copyGate(dir);
      mkdirSync(join(dir, "src"));
      writeFileSync(join(dir, compat), "");
      writeFileSync(join(dir, "src/index.ts"), 'export type { Result } from "./api.js";');
      writeFileSync(join(dir, "src/api.ts"), 'export type { Result } from "./result.js";');
      writeFileSync(join(dir, "src/private.ts"), "export type Private = number;");
      const before = "export interface Result { depth: number | null }";
      writeFileSync(join(dir, output), before);
      const git = gitIn(dir);
      git("init", "-q");
      git("add", "src");
      writeFileSync(join(dir, output), before.replace("number | null", "number | null | string"));
      const run = (changed: string[], gone: string[] = []) =>
        plan(changed, ["test/near.test.ts", compat], {
          ROOT: dir,
          files: [...ALWAYS_GUARDS, compat],
          max: 1,
          gone,
        }).picked;
      const changed = execFileSync("git", ["diff", "--name-only"], { cwd: dir, encoding: "utf8" }).trim().split("\n");
      expect(changed).toEqual([output]);
      expect(run(changed)).toEqual(expect.arrayContaining(["test/near.test.ts", compat]));
      expect(run(["src/index.ts"])).toContain(compat);
      expect(run(["src/private.ts"])).not.toContain(compat);
      rmSync(join(dir, output));
      expect(run([], [output])).toContain(compat);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it.each(["js", "mjs", "cjs", "tsx", "mts", "cts", "json"])(
    "follows .%s inputs of both public guards and lint",
    async (ext) => {
      await withTmpDir((dir) => {
        copyGate(dir);
        mkdirSync(join(dir, "src"));
        const input = `src/data.${ext}`;
        const compat = "test/release-compat.test.ts";
        const surface = "test/public-surface.test.ts";
        const reader = "test/read.test.ts";
        const read = `import "./data.${ext}";`;
        writeFileSync(join(dir, "src/index.ts"), read);
        writeFileSync(join(dir, "src/lint.ts"), read);
        writeFileSync(join(dir, input), "{}");
        writeFileSync(join(dir, reader), 'expect(lint(readFileSync("dataset/p.arch"))).toEqual([]);');
        for (const test of [compat, surface]) writeFileSync(join(dir, test), "");
        const files = [...ALWAYS_GUARDS, compat, surface, reader];
        const extra = { ROOT: dir, files, max: 0 };
        expect(plan([input], [], extra).picked).toEqual(expect.arrayContaining(files));
        expect(plan([`src/other.${ext}`], [], extra).picked).toEqual(ALWAYS_GUARDS);
        rmSync(join(dir, input));
        expect(plan([], [], { ...extra, gone: [input] }).picked).toEqual(expect.arrayContaining(files));
      });
    },
  );

  it("follows an MCP-only non-TS import from release-compat", async () => {
    await withTmpDir((dir) => {
      copyGate(dir);
      const compat = "test/release-compat.test.ts";
      const api = "server.mjs";
      writeFileSync(join(dir, compat), 'import "../server.mjs";');
      writeFileSync(join(dir, api), "");
      const near = "test/near.test.ts";
      const p = plan([api], [near, compat], { ROOT: dir, files: [...ALWAYS_GUARDS, compat], max: 1 });
      expect(p.picked).toEqual(expect.arrayContaining([near, compat]));
    });
  });

  it("keeps release-compat when the MCP compile format changes and the nearest 20 slots are full", () => {
    const compat = "test/release-compat.test.ts";
    const near = Array.from({ length: 20 }, (_, i) => `test/near-${i}.test.ts`);
    const changed = ["packages/mcp/src/tools.ts", "packages/mcp/capabilities.md"];
    const p = plan(changed, [...near, compat], { files: [...ALWAYS_GUARDS, compat] });
    expect(p.extras).toContainEqual(expect.objectContaining({ file: compat, rule: "wakeRules" }));
    expect(p.picked).toEqual(expect.arrayContaining([...near, compat]));
  }, 30_000);

  describe("public types and published samples (RM9.656)", () => {
    const surface = "test/public-surface.test.ts";
    const samples = [
      "playground/test/samples.test.ts",
      "test/tools-extend-without-fork.test.ts",
      "test/tools-reusable-parts.test.ts",
      "test/cli-transform.test.ts",
      "test/tools-dishwasher-door.test.ts",
      "test/cli-new-template.test.ts",
    ];
    const near = Array.from({ length: 20 }, (_, i) => `test/near-${i}.test.ts`);
    const inventory = [...ALWAYS_GUARDS, surface, ...samples];

    it("charges the five required checks first, then fills the exact remaining seconds cheapest first", () => {
      const required = [surface, ...samples.slice(0, 4)];
      const costly = "test/tools-dishwasher-door.test.ts";
      const cheap = "test/cli-new-template.test.ts";
      const durations = {
        ...Object.fromEntries(required.map((f) => [f, 2])),
        "test/tools-extend-without-fork.test.ts": 40,
        [costly]: 1.2,
        [cheap]: 0.7,
      };
      const pick = (sampleSecs: number) =>
        planTests({
          ROOT,
          inputs,
          files: inventory,
          changed: ["src/lint/rules/bed-head-at-window.ts"],
          related: [...required, cheap, ...near],
          sampleSecs,
          durations,
          handSecs: 0,
          pinSecs: 0,
        });
      const zero = pick(0);
      expect(zero.picked).toEqual(expect.arrayContaining([...required]));
      expect(files_(zero.unrunSamples)).toEqual([costly]);
      expect(zero.picked).toContain(cheap); // Independently selected by import distance.
      const exact = pick(48.7);
      expect(exact.picked).toEqual(expect.arrayContaining([...required, cheap, ...near]));
      expect(exact.picked).not.toContain(costly);
      expect(files_(exact.unrunSamples)).toEqual([costly]);
      expect(new Set(exact.picked).size).toBe(exact.picked.length);
      expect(pick(49.9).unrunSamples).toEqual([]);
    });

    it("charges the missing table rows and keeps the four sample regressions under the default budget", () => {
      expect(SAMPLE_SECS).toBe(80);
      const p = planTests({
        ROOT,
        inputs,
        files: inventory,
        changed: ["src/lint/rules/bed-head-at-window.ts"],
        related: near,
        durations: { [surface]: 6.6, "playground/test/samples.test.ts": 1.6 },
      });
      expect(p.picked).toEqual(expect.arrayContaining([...near, surface, ...samples.slice(0, 4)]));
      expect(p.unrunSamples).toEqual([
        expect.objectContaining({ file: "test/cli-new-template.test.ts", secs: 8.3 }),
        expect.objectContaining({ file: "test/tools-dishwasher-door.test.ts", secs: 36.5 }),
      ]);
      expect(p.picked).not.toContain("test/tools-dishwasher-door.test.ts");
    });

    it.each([
      ["through a variable", "const found = lint(s); expect(found).toEqual([]);"],
      ["through a typed variable", "const found: readonly Diagnostic[] = lint(s); expect(found.length).toBe(0);"],
      ["after await", "const found = await lint(s); expect(found).toEqual([]);"],
      ["directly after await", "expect(await lint(s)).toEqual([]);"],
      ["after a parenthesised await", "expect((await lint(s)).length).toBe(0);"],
      ["in an awaited spread", "const found = [...(await lint(s))]; expect(found).toEqual([]);"],
      ["by destructuring", "const [first] = lint(s); expect(first).toBeUndefined();"],
      ["by rest binding", "const [...all] = lint(s); expect(all).toEqual([]);"],
      ["in a tuple", "const [other, found] = [compile(s), lint(s)]; expect(found).toEqual([]);"],
      ["in a spread", "const found = [...lint(s)]; expect(found).toHaveLength(0);"],
      [
        "beside filtered diagnostics",
        `const found = [
        ...compile(s, { noCache: true }).diagnostics.filter(isError),
        ...lint(s)
      ].map((d) => d.code); expect(found).toEqual([]);`,
      ],
      ["before filtered diagnostics", "expect([...lint(s), ...other.filter(isError)]).toEqual([]);"],
      ["in an awaited tuple", "const [found] = await Promise.all([lint(s)]); expect(found).toEqual([]);"],
      ["beside a filter", "expect(lint(s), names.filter(ok).join()).toEqual([]);"],
      ["before a filter", "if (plans.filter(ok).length) expect(lint(s)).toEqual([]);"],
      ["across lines", "expect(\n  lint(s),\n  'fixed plan',\n).toHaveLength(\n  0,\n);"],
    ])("recognises a complete clean result %s without accepting a filtered list", async (_, check) => {
      await withTmpDir((dir) => {
        copyGate(dir);
        const input = "dataset/plan.arch";
        const reader = "test/new-reader.test.ts";
        const filtered = "test/filtered.test.ts";
        const read = `const s = readFileSync("${input}");\n`;
        writeFileSync(join(dir, reader), read + check);
        writeFileSync(join(dir, filtered), read + check.replace("lint(s)", "lint(s).filter(isError)"));
        const extra = { ROOT: dir, files: [...ALWAYS_GUARDS, reader, filtered], max: 0 };
        expect(plan([input], [], extra).picked).toEqual([...ALWAYS_GUARDS, reader]);
      });
    });

    it("finds the placement lesson's combined diagnostics beyond the nearest slots", () => {
      const sample = "docs/lessons/pages/placement.arch";
      const reader = "test/docs-page-pictures.test.ts";
      const p = plan([sample], [], { files: [...ALWAYS_GUARDS, reader], max: 0 });
      expect(p.extras).toContainEqual({
        file: reader,
        rule: "publishedSamples",
        why: `published sample checks depend on ${sample}`,
      });
    });

    it("matches lesson sources and a filter inside the call but leaves filtered warnings out", async () => {
      await withTmpDir((dir) => {
        copyGate(dir);
        const path = "docs/lessons/repair.arch";
        const reader = "test/read.test.ts";
        const subset = "test/subset.test.ts";
        const read = `const s = readFileSync("${path}");`;
        writeFileSync(join(dir, reader), read + "expect(lint(s, { rules: all.filter(ok) })).toEqual([]);");
        writeFileSync(join(dir, subset), read + "expect(lint(s).map(code).filter(ok)).toEqual([]);");
        const extra = { ROOT: dir, files: [...ALWAYS_GUARDS, reader, subset], max: 0 };
        expect(plan([path], [], extra).picked).toEqual([...ALWAYS_GUARDS, reader]);
        expect(plan(["docs/lessons/other.md"], [], extra).picked).toEqual(ALWAYS_GUARDS);
      });
    });

    it("keeps the dataset reader ahead of required samples triggered only by a non-TS change", () => {
      const dataset = "test/dataset.test.ts";
      const opts = { files: [...inventory, dataset], max: 0 };
      const original = plan(["dataset/plan.arch"], [], opts).picked;
      expect(original).toContain(dataset);
      const changed = ["dataset/plan.arch", "src/lint/NOTES.md"];
      expect(plan(changed, [], opts).picked).toEqual(expect.arrayContaining(original));
      expect(plan([...changed].reverse(), [], opts).picked).toEqual(expect.arrayContaining(original));
    });

    it("adds new readers only in spare sample budget, even if a new reader is cheaper", async () => {
      await withTmpDir((dir) => {
        copyGate(dir);
        const path = "dataset/plan.arch";
        const old = "test/old.test.ts";
        const added = "test/added.test.ts";
        const read = `const s = readFileSync("${path}");`;
        writeFileSync(join(dir, old), read + "expect(lint(s)).toEqual([]);");
        writeFileSync(join(dir, added), read + "expect(await lint(s)).toEqual([]);");
        const opts = {
          ROOT: dir,
          files: [...ALWAYS_GUARDS, old, added],
          changed: [path],
          related: [],
          max: 0,
          durations: { [old]: 2, [added]: 1 },
        };
        const tight = planTests({ ...opts, sampleSecs: 2 });
        expect(tight.picked).toEqual([...ALWAYS_GUARDS, old]);
        expect(files_(tight.unrunSamples)).toEqual([added]);
        expect(planTests({ ...opts, sampleSecs: 3 }).picked).toEqual([...ALWAYS_GUARDS, old, added]);
      });
    });

    it("charges new required readers only after the original sample on an exact budget", async () => {
      await withTmpDir((dir) => {
        copyGate(dir);
        const old = "test/old.test.ts";
        const added = "test/cli-transform.test.ts";
        writeFileSync(join(dir, old), 'expect(lint(readFileSync("dataset/p.arch"))).toEqual([]);');
        writeFileSync(join(dir, added), "");
        const opts = {
          ROOT: dir,
          files: [...ALWAYS_GUARDS, old, added],
          changed: ["dataset/p.arch", "src/lint/reader.mjs"],
          related: [],
          max: 0,
          durations: { [old]: 2, [added]: 1 },
        };
        const tight = planTests({ ...opts, sampleSecs: 2 });
        expect(tight.picked).toEqual([...ALWAYS_GUARDS, old]);
        expect(files_(tight.unrunSamples)).toEqual([added]);
        expect(planTests({ ...opts, sampleSecs: 3 }).picked).toEqual([...ALWAYS_GUARDS, old, added]);
      });
    });

    it("does not let a new public-surface edge displace an old dataset assertion", async () => {
      await withTmpDir((dir) => {
        copyGate(dir);
        mkdirSync(join(dir, "src"));
        // A module named "public" would independently wake the surface test by name.
        writeFileSync(join(dir, "src/index.ts"), 'import "./codec-edge.mjs";');
        writeFileSync(join(dir, "src/codec-edge.mjs"), "");
        writeFileSync(join(dir, surface), "");
        const old = "test/old.test.ts";
        writeFileSync(join(dir, old), 'expect(lint(readFileSync("dataset/p.arch"))).toEqual([]);');
        const opts = {
          ROOT: dir,
          files: [...ALWAYS_GUARDS, old, surface],
          changed: ["dataset/p.arch", "src/codec-edge.mjs"],
          related: [],
          max: 0,
          durations: { [old]: 2, [surface]: 1 },
        };
        const tight = planTests({ ...opts, sampleSecs: 2 });
        expect(tight.picked).toEqual([...ALWAYS_GUARDS, old]);
        expect(files_(tight.unrunSamples)).toEqual([surface]);
        expect(planTests({ ...opts, sampleSecs: 3 }).picked).toEqual(expect.arrayContaining([surface, old]));
      });
    });

    it("keeps an existing named pick when a new reader also has a matching name", async () => {
      await withTmpDir((dir) => {
        copyGate(dir);
        const named = Array.from({ length: 6 }, (_, i) => `test/reader-${i}.test.ts`);
        const added = "test/reader-new.test.ts";
        const old = "test/record-check.test.ts";
        const changed = ["dataset/new.arch", "scripts/reader.mjs", "scripts/record.mjs"];
        for (const file of [...named, old]) writeFileSync(join(dir, file), "");
        writeFileSync(join(dir, added), 'expect(await lint(readFileSync("dataset/new.arch"))).toEqual([]);');
        const extra = {
          ROOT: dir,
          files: [...ALWAYS_GUARDS, ...named, added, old],
          durations: { [old]: 3, [added]: 1, [named[0]!]: 1 },
          max: 0,
        };
        // Seven hits are a family and don't wake namedTests. A new sample match
        // must not change the membership seen by the other selectors.
        expect(plan(changed, [], extra).picked).toEqual([...ALWAYS_GUARDS, old, added]);
        // A newly recognised lint dependency can wake an existing assertion, too.
        writeFileSync(join(dir, added), 'expect(lint(readFileSync("dataset/new.arch"))).toEqual([]);');
        expect(plan(["src/lint/other.mjs", ...changed.slice(1)], [], extra).picked).toEqual([
          ...ALWAYS_GUARDS,
          old,
          added,
        ]);
      });
    });

    it("finds the strict-clean generated rows on dataset and lint changes", () => {
      const dataset = "test/dataset.test.ts";
      for (const path of ["dataset/generate.ts", "src/lint.ts"]) {
        const p = plan([path], [], { files: [...ALWAYS_GUARDS, dataset], max: 0 });
        expect(p.extras, path).toContainEqual(expect.objectContaining({ file: dataset, rule: "publishedSamples" }));
      }
    });

    it("reads literal Git paths for a staged sample and an untracked sample and names every cut", async () => {
      await withTmpDir((dir) => {
        copyGate(dir);
        const git = gitIn(dir);
        git("init", "-q");
        writeFileSync(join(dir, "package.json"), '{"workspaces":[]}');
        const staged = "tools/卧室/房间.arch";
        const other = "tools/厨房/房间.arch";
        const reader = "test/卧室.test.ts";
        const cut = ["test/贵.test.ts", "test/慢.test.ts"];
        for (const f of [staged, other]) mkdirSync(dirname(join(dir, f)), { recursive: true });
        for (const f of [reader, ...cut]) {
          writeFileSync(join(dir, f), `expect(lint(readFileSync("${f === reader ? staged : other}"))).toEqual([]);`);
        }
        writeFileSync(join(dir, "test/.durations.json"), JSON.stringify(Object.fromEntries(cut.map((f) => [f, 999]))));
        // Each process costs on Windows. One `add` stages everything and the commit leaves tools/ out, so the
        // sample is staged and not committed; commit's own maintenance process is off.
        writeFileSync(join(dir, staged), "a");
        git("add", "-A");
        git("-c", "maintenance.auto=false", "commit", "-qm", "base", "--", ":!tools");
        writeFileSync(join(dir, other), "b");
        const args = ["scripts/check-quick.mjs", "--base", "HEAD", "--list", "--max", "0"];
        const out = execFileSync(process.execPath, args, { cwd: dir, encoding: "utf8" });
        expect(out).toContain("2 changed files");
        expect(out).toContain(`+ ${reader} (published sample checks depend on ${staged}`);
        for (const file of cut) {
          expect(out).toContain(`NOT run: ${file}`);
          expect(out).not.toContain(`+ ${file}`);
        }
      });
    }, 30_000);

    it("gives the refusal step table for #2522 priority over cheaper import walkers inside HAND_SECS", () => {
      const af9 = "test/af9-fixes.test.ts";
      const other = "test/compile-path-intent.test.ts";
      const choose = (handSecs: number) =>
        plan(["src/ir.ts", "src/resolve-full.ts", "src/ir/side-table-reads.ts"], [other, af9], {
          files: [...ALWAYS_GUARDS, other, af9],
          durations: { [af9]: 12.6, [other]: 1.2 },
          max: 0,
          handSecs,
          // Who wins the 60 seconds. `structureTests` runs the loser all the same (TR59).
          structureSecs: -1,
        }).picked;
      expect(choose(12.6)).toEqual([...ALWAYS_GUARDS, af9]);
      expect(choose(12.5)).toEqual([...ALWAYS_GUARDS, other]);
    });

    it.each([
      ["RM9.630", "src/geometry/arc.ts", [surface]],
      ["RM9.347", "src/lint/rules/bed-head-at-window.ts", samples],
    ] as const)("%s keeps its regression tests beyond all 20 ordinary slots", (_, path, expected) => {
      // All six readers fit at these prices. The default-budget case above covers real cuts.
      const durations = Object.fromEntries(inventory.map((f) => [f, 1]));
      const p = plan([path], [...near, ...expected], { files: inventory, durations, pinSecs: 0, handSecs: 0 });
      expect(files_(p.extras)).toEqual(expect.arrayContaining([...expected]));
      expect(p.picked).toEqual(expect.arrayContaining(near));
      expect(new Set(p.picked).size).toBe(p.picked.length);
    });

    it("distinguishes a page edit from the surface map, and leaves even the first nearest slot free", () => {
      const pick = (path: string) => plan([path], [surface, ...near], { files: inventory, max: 1 });
      const page = plan(["docs/analysis.md"], [], { files: inventory, max: 0 });
      expect(page.picked).toEqual(ALWAYS_GUARDS);
      expect(pick("docs/agents/public-surface.md").picked).toEqual([...ALWAYS_GUARDS, surface, near[0]]);
    });

    it("keeps the playground and tool inputs separate and counts a renamed-away sample", () => {
      const pick = (changed: string[], gone: string[] = []) =>
        plan(changed, [], { files: inventory, max: 0, gone }).picked;
      expect(pick(["playground/src/samples.ts"])).toEqual([...ALWAYS_GUARDS, "playground/test/samples.test.ts"]);
      expect(pick([], ["tools/reusable-parts/parts/bedroom.arch"])).toEqual([
        ...ALWAYS_GUARDS,
        "test/tools-reusable-parts.test.ts",
      ]);
    });

    it("discovers a new recipe through its helper and follows finish and repair past a cycle", async () => {
      await withTmpDir((dir) => {
        copyGate(dir);
        const sample = "tools/example-kit/卧室.arch";
        const reader = "test/new-reader.test.ts";
        const other = "test/compile-only.test.ts";
        const tree = {
          "src/finish.ts": 'import "./shared.js";',
          "src/shared.ts": 'import "./finish.js";',
          "src/repair.ts": 'import "./move.js";',
          "src/move.ts": "",
          "src/index.ts": 'export type { Room } from "./types.js";',
          "src/types.ts": "export type Room = string;",
          [surface]: "",
          "test/read.ts": `export const plan = readFileSync("${sample}", "utf8");`,
          [reader]: 'import { plan } from "./read.js";\nexpect(lint(plan)).toHaveLength(0);',
          [other]: 'import { plan } from "./read.js"; expect(compile(plan).errors).toEqual([]);',
        };
        mkdirSync(join(dir, "src"));
        for (const [path, text] of Object.entries(tree)) writeFileSync(join(dir, path), text);
        const pick = (changed: string[], gone: string[] = []) =>
          plan(changed, [], { ROOT: dir, files: [...ALWAYS_GUARDS, ...Object.keys(tree)], gone, max: 0 }).picked;
        for (const path of [sample, "src/shared.ts", "src/move.ts"]) {
          expect(pick([path]), path).toEqual([...ALWAYS_GUARDS, reader]);
        }
        expect(pick([], [sample])).toEqual([...ALWAYS_GUARDS, reader]);
        expect(pick(["tools/other-kit/卧室.arch"])).toEqual(ALWAYS_GUARDS);
        expect(pick(["src/unrelated.ts"])).toEqual(ALWAYS_GUARDS);
        expect(pick(["src/types.ts"])).toEqual([...ALWAYS_GUARDS, surface]);
      });
    });
  });

  it("caps own + guards + nearest at --max and puts the extras beyond it", () => {
    const related = Array.from({ length: 30 }, (_, i) => `test/near-${i}.test.ts`);
    const p = plan(["src/lint/rules/room-contents.ts"], related, { max: 7 });
    const capped = p.picked.filter((f) => f.startsWith("test/near-"));
    expect(capped).toEqual(related.slice(0, 7));
    expect(p.extras.length).toBeGreaterThan(0);
    expect(p.picked).toHaveLength(7 + p.extras.length);
  }, 30_000);

  it("selects the three scanners CI has failed on, by their rule", () => {
    const rule = (changed: string[], file: string) => plan(changed, []).extras.find((e) => e.file === file)?.rule;
    const testOnly = plan(["test/cache.test.ts"], []);
    expect(testOnly.extras.find((e) => e.file === "test/no-cli-spawn.test.ts")?.rule).toBe("treeGuards");
    expect(testOnly.picked).not.toContain("test/new-families-byte-identity.test.ts");
    expect(rule(["src/cli/commands-analyze.ts"], "test/lint-provenance.test.ts")).toBe("treeGuards");
    expect(rule(["scripts/gen-module-map.ts"], "test/no-replace-chain-escapers.test.ts")).toBe("treeGuards");
    expect(rule(["src/lint/rules/room-contents.ts"], "test/lint-room-contents.test.ts")).toBe("namedTests");
  }, 30_000);

  it("selects the recursion audit for a src-only edit with no related tests", () => {
    const p = plan(["src/parser.ts"], []);
    const audit = "test/recursion-audit.test.ts";
    expect(p.picked).toContain(audit);
    expect(p.extras.find((e) => e.file === audit)?.rule).toBe("treeGuards");
  }, 30_000);

  it.each([
    ["src/new.ts", "src"],
    ["src/lint/rules/new.ts", "src"],
    ["packages/archlang-3d/src/new.ts", "packages"],
    ["packages/archlang-3d/src/mesh/slab.ts", "packages"],
  ])(
    "selects the argument spread scan without an import or a free nearest slot for %s",
    (path, root) => {
      const p = plan([path], [], { max: 0 });
      const file = "test/no-argument-spread.test.ts";
      expect(p.extras).toContainEqual({ file, rule: "treeGuards", why: `scans ${root}/` });
      expect(p.picked.filter((f) => f === file)).toEqual([file]);
    },
    30_000,
  );

  it("keeps a removed directory input in scope and skips the neighbouring package and test trees", () => {
    const file = "test/no-argument-spread.test.ts";
    const changed = ["packages/mcp/src/server.ts", "packages/archlang-3d/test/mesh.test.ts"];
    expect(plan(changed, [], { max: 0 }).picked).not.toContain(file);
    expect(plan(changed, [], { max: 0, gone: ["packages/archlang-3d/src/mesh/roof.ts"] }).picked).toContain(file);
  }, 30_000);

  it("finds the other literal directory and filtered source walks within the real scanner budget", () => {
    const changed = ["src/error-catalog/new.ts", "src/lint/rules/other.ts", "test/new.test.ts"];
    // Prices written here, not read: a refreshed table moved this pick though no rule had changed (TR59).
    const prices = {
      "test/block-stair-shaft.test.ts": 3,
      "test/core-no-3d.test.ts": 3.7,
      "test/error-value-law.test.ts": 7.9,
      "test/explain.test.ts": 1,
      "test/lint-provenance.test.ts": 3.8,
      "test/merge-train.test.ts": 12.5,
      "test/no-import-side-effects.test.ts": 2.9,
      "test/pure-guard.test.ts": 4.1,
      "test/sheet-text.test.ts": 4,
    };
    const got = files_(treeGuards(ROOT, changed, files, TREE_MAX_FILES, TREE_MAX_SECS, prices, inputs));
    for (const name of [
      "block-stair-shaft",
      "corpus-digests",
      "error-catalog-families",
      "error-value-law",
      "id-readers",
      "keep-measures-handed",
      "keep-site-entries",
      "no-argument-spread",
    ])
      expect(got).toContain(`test/${name}.test.ts`);
  }, 30_000);

  it("keeps direct scans ahead of inferred ones when only one fits", () => {
    const direct = "test/recursion-audit.test.ts";
    const inferred = "test/id-readers.test.ts";
    const pair = [inferred, direct];
    const pick = (slots: number, seconds: number) =>
      files_(treeGuards(ROOT, ["src/new.ts"], pair, slots, seconds, { [direct]: 2, [inferred]: 1 }, inputs));
    expect(pick(2, 3)).toEqual([direct, inferred]);
    expect(pick(1, 3)).toEqual([direct]);
    expect(pick(2, 2)).toEqual([direct]);
  });

  it("keeps the spread scan once when the same edit reaches both trees and fills the scanner slots", () => {
    const got = files_(treeGuards(ROOT, files, files, TREE_MAX_FILES, TREE_MAX_SECS, undefined, inputs));
    expect(got.filter((f) => f === "test/no-argument-spread.test.ts")).toHaveLength(1);
  }, 30_000);

  it("keeps a later hand-written reader when an earlier one is also an inferred scan", async () => {
    await withTmpDir((dir) => {
      copyGate(dir);
      const first = "test/first.test.ts";
      const middle = "test/middle.test.ts";
      const last = "test/last.test.ts";
      writeFileSync(join(dir, first), 'const dir = "src"; readdirSync(dir); readFileSync("src/x.ts");');
      writeFileSync(join(dir, middle), 'readFileSync("src/y.ts");');
      writeFileSync(join(dir, last), 'readFileSync("src/x.ts");');
      // The two queues take turns. Skipping the first charge would let the middle test take the last slot.
      const options = {
        ROOT: dir,
        files: [...ALWAYS_GUARDS, first, middle, last],
        durations: { [first]: 1, [middle]: 3, [last]: 2 },
        max: 0,
        handSecs: 3,
      };
      expect(plan(["src/x.ts", "src/y.ts"], [], options).picked).toEqual([...ALWAYS_GUARDS, first, last]);
      expect(plan(["src/other.ts"], [], options).picked).toEqual([...ALWAYS_GUARDS, first]);
    });
  });

  it("selects the workspace seam guard exactly once for a package change", () => {
    const p = plan(["packages/mcp/src/server.ts"], []);
    expect(p.picked.filter((f) => f === "test/workspace-seams.test.ts")).toHaveLength(1);
  }, 30_000);

  it("keeps the exact core test at the named cutoff in the multi-module roof change (#2238)", () => {
    const changed = ["src/analyze/roof-valleys.ts", "src/analyze/headroom.ts", "src/analyze/dormer-at-wing.ts"];
    const tests = [
      "test/headroom-meter.test.ts",
      "test/describe-headroom.test.ts",
      "test/headroom-ridge-byte-identity.test.ts",
      "test/headroom-warning-work.test.ts",
      "test/dormer-at-wing.test.ts",
      "packages/archlang-3d/test/roof-valleys.test.ts",
      "test/roof-valleys.test.ts",
    ];
    const durations = Object.fromEntries(tests.map((f, i) => [f, i < 2 ? 1.1 : 1.4]));
    const related = [...Array.from({ length: 301 }, (_, i) => `test/far-${i}.test.ts`), "test/roof-valleys.test.ts"];
    const p = plan(changed, related, { max: 300, files: [...ALWAYS_GUARDS, ...tests], durations });
    expect(p.picked).toContain("test/roof-valleys.test.ts");
    expect(p.extras.filter((g) => g.rule === "namedTests")).toHaveLength(5);
    expect(files_(namedTests([changed[0]], tests, durations))).toContain("test/roof-valleys.test.ts");
  }, 30_000);

  it("selects corpus pins for a src change even with a full set of tree scanners", () => {
    const scanners = Array.from({ length: TREE_MAX_FILES }, (_, i) => `test/scanner-${i}.test.ts`);
    const pins = Array.from({ length: 13 }, (_, i) => `test/pin-${i}.test.ts`);
    const dir = mkdtempSync(join(tmpdir(), "gate-extras-"));
    try {
      copyGate(dir);
      for (const f of scanners) writeFileSync(join(dir, f), 'readdirSync("src").map((f) => readFileSync(f));');
      const corpusDir = "examples";
      for (const f of pins) writeFileSync(join(dir, f), `readdirSync("${corpusDir}"); digest();`);
      // Fill the nearest slot so only the corpus rule can select these reachable pins.
      const near = "test/near.test.ts";
      const p = plan(["src/lint.ts"], [near, ...pins], {
        ROOT: dir,
        files: [...ALWAYS_GUARDS, ...scanners, ...pins, near],
        max: 1,
        durations: Object.fromEntries(pins.map((f) => [f, 2])),
      });
      const by = (rule: string) => files_(p.extras.filter((g) => g.rule === rule)).sort();
      expect(by("corpusPins")).toEqual([...pins].sort());
      expect(by("treeGuards")).toEqual([...scanners].sort());
      expect(p.picked).toEqual(expect.arrayContaining([...ALWAYS_GUARDS, near, ...scanners, ...pins]));
      expect(new Set(p.picked).size).toBe(p.picked.length);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("keeps each extra under its own cap whatever the change set", () => {
    const changed = [
      "src/lint.ts",
      "test/a.test.ts",
      "scripts/a.mjs",
      "eval/a.ts",
      ".claude/hooks/a.mjs",
      "src/room-contents.ts",
    ];
    const p = plan(
      changed,
      files.filter((f) => /^test\/.*\.test\.ts$/.test(f)),
    );
    const by = (rule: string) => p.extras.filter((e) => e.rule === rule);
    expect(by("treeGuards").length).toBeLessThanOrEqual(TREE_MAX_FILES);
    expect(by("namedTests").length).toBeLessThanOrEqual(5);
  }, 30_000);

  it("beyond the always-run guards: sample checks for a plan, none for its SVG, docs-flags for a page it reads", () => {
    const always = ALWAYS_GUARDS.map((f: string) => ["alwaysGuards", f]);
    expect(plan(["docs/agents/commands.md"], []).extras.map((e) => [e.rule, e.file])).toEqual([
      ...always,
      ["textGuards", DOCS_FLAGS],
    ]);
    expect(plan(["examples/studio.svg"], [], { max: 0 }).extras.map((e) => [e.rule, e.file])).toEqual(always);
    const extras = plan(["examples/studio.arch"], [], { max: 0 }).extras;
    expect(extras.filter((e) => e.rule !== "publishedSamples").map((e) => [e.rule, e.file])).toEqual(always);
    expect(files_(extras)).toContain("test/playground-examples-rows.test.ts");
  }, 30_000);

  describe("the tests a kind of change has failed in CI (WAKE_RULES, RM9.512)", () => {
    const woken = (changed: string[]) => files_(wokenTests(changed, files));
    const visual = "test/visual.test.ts";
    const keep = "test/keep-byte-identity.test.ts";

    it("the CLI manifest wakes the contract, help, flag, manifest and spec-length tests", () => {
      expect(woken(["src/manifest.ts"]).sort()).toEqual([
        "test/cli-contract.test.ts",
        "test/cli-flag-matrix.test.ts",
        "test/cli-help.test.ts",
        "test/cli-manifest.test.ts",
        "test/llm-spec-drift.test.ts",
      ]);
    });

    it("the one-page spec and its generator wake the test that reads its sentences (TR57)", () => {
      for (const f of ["spec.llm.md", "scripts/gen-llm-spec.ts"])
        expect(woken([f]), f).toEqual(["test/llm-spec-drift.test.ts"]);
    });

    it("a catalogue text wakes the goldens and the law over every shipped plan; a lint rule the goldens and the fix-site scans", () => {
      const sites = ["test/fix-coverage.test.ts", "test/fixable-codes.test.ts"];
      for (const f of ["src/error-catalog/rooms.ts", "src/error-catalog-fixes.ts"])
        expect(woken([f])).toEqual([visual, keep]);
      for (const f of ["src/lint/rules/doors.ts", "src/lint.ts"]) expect(woken([f]), f).toEqual([visual, ...sites]);
      expect(woken(["src/lint/clearance-measure.ts"])).toEqual([visual]);
      expect(woken(["src/lint/rules/doors.ts", "src/error-catalog.ts"])).toEqual([visual, keep, ...sites]);
    });

    it("what an accessible drawing says wakes its three hand-written tests, one of them the playground's", () => {
      for (const f of ["src/describe/caption.ts", "src/describe.ts", "src/backends/svg.ts", "src/analyze/net-area.ts"])
        expect(woken([f]), f).toEqual([
          "test/accessible-svg.test.ts",
          "test/acc-metadata.test.ts",
          "playground/test/embed-caption.test.ts",
          ...(/^src\/(?:describe|analyze)\//.test(f) ? ["test/hostile-inputs-facts.test.ts"] : []),
        ]);
    });

    it("a fact's module wakes the hostile inputs, and a browser test file the shard lists (RM9.591)", () => {
      for (const f of ["src/analyze/egress.ts", "src/describe/new.ts"])
        expect(woken([f]), f).toContain("test/hostile-inputs-facts.test.ts");
      for (const f of ["playground/e2e/not-written-yet.spec.ts", "docs-site/e2e/new.spec.ts"])
        expect(woken([f]), f).toEqual(["test/e2e-shards.test.ts"]);
      expect(woken(["playground/e2e/fixtures.ts"])).toEqual([]);
    });

    it("a decision record wakes the page table's test, a new one too", () => {
      expect(woken(["docs/adr/9999-not-written-yet.md"])).toEqual(["test/docs-page-meta.test.ts"]);
      expect(woken(["docs/adr/README/x.md", "docs/testing.md"])).toEqual([]);
    });

    it("the syntax tree's module and the package root wake the test of the root's values (RM9.591)", () => {
      for (const f of ["src/ast.ts", "src/index.ts"]) expect(woken([f]), f).toEqual(["test/index-values.test.ts"]);
    });

    it("every file that yields the error value wakes its law, and what the MCP servers say their two tests (RM9.591)", () => {
      const law = "test/error-value-law.test.ts";
      const yields = files.filter(
        (f) => /^src\/.*\.ts$/.test(f) && readFileSync(join(ROOT, f), "utf8").includes("// error value:"),
      );
      expect(yields.length).toBeGreaterThan(3);
      for (const f of [...yields, "src/builtins.ts", "src/ir/new.ts"]) expect(woken([f]), f).toContain(law);
      for (const f of [
        "packages/mcp/src/tools.ts",
        "packages/mcp-worker/src/server.ts",
        "packages/mcp/capabilities.md",
      ])
        expect(woken([f]), f).toEqual([
          "packages/mcp/test/tool-bytes.test.ts",
          "packages/mcp/test/capabilities.test.ts",
        ]);
    });

    it("a stair's reading wakes every block-stair suite, a new one too", () => {
      const all = files.filter((f) => /^test\/block-stair.*\.test\.ts$/.test(f));
      expect(all.length).toBeGreaterThan(8);
      for (const f of [
        "src/stair-rise.ts",
        "src/lint/stair-facts.ts",
        "src/elements/stair.ts",
        "src/analyze/headroom.ts",
        "src/analyze/shaft-walk.ts",
      ])
        expect(woken([f]), f).toEqual(expect.arrayContaining(all));
      expect(files_(wokenTests(["src/stair-rise.ts"], ["test/block-stair-new.test.ts"]))).toEqual([
        "test/block-stair-new.test.ts",
      ]);
    });

    it("wakes nothing for another module, a test or a page, and names no test the tree lacks", () => {
      for (const f of [
        "src/furnish.ts",
        "src/theme.ts",
        "test/stair-rail.test.ts",
        "docs/stairs.md",
        "src/cli/lint.md",
      ])
        expect(woken([f]), f).toEqual([]);
      for (const rule of WAKE_RULES)
        if (Array.isArray(rule.tests)) for (const t of rule.tests) expect(files).toContain(t);
    });

    it("a woken test is only added: it stays when it is a nearest test, and no other pick leaves for it", () => {
      const picked = (changed: string[], related: string[]) => plan(changed, related).picked;
      const lint = "test/block-stair-lint.test.ts";
      expect(picked(["src/stair-rise.ts"], [lint])).toContain(lint);
      const near = [
        "test/lint-hint-paste.test.ts",
        "test/lint-furniture-on-stair.test.ts",
        ...Array.from({ length: 18 }, (_, i) => `test/near-${i}.test.ts`),
      ];
      const p = picked(["src/lint/stair-facts.ts"], near);
      expect(p).toEqual(expect.arrayContaining([...near, visual, lint]));
    }, 30_000);
  });

  it("a branch's own changed tests are never cut by --max; tests a merged branch brought are, and come after", () => {
    const own = Array.from({ length: 5 }, (_, i) => `test/own-${i}.test.ts`);
    const theirs = Array.from({ length: 5 }, (_, i) => `test/a-theirs-${i}.test.ts`);
    const p = plan([...theirs, ...own], [...theirs, ...own], { max: 3, mine: own });
    expect(p.picked.filter((f) => /own-|theirs-/.test(f))).toEqual(own);
    const q = plan([...theirs, ...own], [...theirs, ...own], { max: 7, mine: own });
    expect(q.picked.filter((f) => /own-|theirs-/.test(f))).toEqual([...own, ...theirs.slice(0, 2)]);
  }, 30_000);

  describe("the always-run guards", () => {
    it("include context-size even on pages the named-module rule cannot see", () => {
      const guard = "test/context-size.test.ts";
      expect(files_(namedTests(["src/context-size.ts"], files))).toContain(guard);
      expect(files_(namedTests(["docs-site/agents.md"], files))).not.toContain(guard);
      expect(plan(["docs-site/agents.md"], []).picked).toContain(guard);
    }, 30_000);

    it("refuse a single missing guard by name even when a renamed copy exists", () => {
      const renamed = files.map((f) => (f === "test/context-size.test.ts" ? "test/renamed.test.ts" : f));
      expect(() => alwaysGuards(renamed, ROOT)).toThrow("test/context-size.test.ts");
    });

    it("reserve no slot in the capped list, even for a changed guard", () => {
      const near = "test/near.test.ts";
      const p = plan(["test/context-size.test.ts"], ["test/context-size.test.ts", near], {
        files: [...ALWAYS_GUARDS, near],
        max: 1,
      });
      expect(p.picked).toEqual([...ALWAYS_GUARDS, near]);
    }, 30_000);

    it("leave both the scanner slot and its seconds to the next eligible test", () => {
      const dir = mkdtempSync(join(tmpdir(), "gate-slots-"));
      try {
        mkdirSync(join(dir, "test"));
        const first = "test/agent-text-hygiene.test.ts";
        const next = "test/other.test.ts";
        for (const f of [first, next]) writeFileSync(join(dir, f), 'readdirSync("src").map(f => readFileSync(f));');
        for (const secs of [0.5, 1]) {
          const d = { [first]: secs, [next]: secs };
          expect(files_(treeGuards(dir, ["src/x.ts"], [first, next], 1, 1, d))).toEqual([next]);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("name the five required files and keep their recorded time budget", () => {
      expect([...ALWAYS_GUARDS].sort()).toEqual([
        "packages/archlang-3d/test/package-meta.test.ts",
        "test/agent-text-hygiene.test.ts",
        "test/context-size.test.ts",
        "test/no-duplicate-helpers.test.ts",
        "test/workspace-seams.test.ts",
      ]);
      expect(files_(alwaysGuards(files))).toEqual(ALWAYS_GUARDS);
      expect(ALWAYS_MAX_SECS).toBe(10);
    });

    // The changed paths are from the branches that went red: a workspace's source, README and test, the
    // playground, a page, an agent rule, a workflow, and a change set that only deletes.
    it.each([
      ["packages/archlang-3d/src/mesh/flat-roof.ts"],
      ["packages/archlang-3d/README.md"],
      ["packages/archlang-3d/test/site-ground.test.ts"],
      ["playground/src/compiler.ts"],
      ["examples/studio.arch"],
      ["docs-site/agents.md"],
      ["docs/agents/commands.md"],
      [".claude/commands/release-check.md"],
      [".github/workflows/release.yml"],
      ["src/diff.ts"],
      ["package.json"],
    ])(
      "run for a change to %s, outside --max",
      (f) => {
        expect(plan([f], [], { max: 0 }).picked).toEqual(expect.arrayContaining(ALWAYS_GUARDS));
      },
      30_000,
    );

    it("run when the branch only deletes files", () => {
      expect(plan([], [], { gone: ["docs/old.md"] }).picked).toEqual(ALWAYS_GUARDS);
    }, 30_000);

    it("cost no other extra its place and run once even when also reached by imports", () => {
      const p = plan(["src/lint.ts", "test/cache.test.ts"], ["test/workspace-seams.test.ts"]);
      expect(p.picked).toEqual(expect.arrayContaining(files_(realTreeGuards(["src/lint.ts", "test/cache.test.ts"]))));
      expect(new Set(p.picked).size).toBe(p.picked.length);
    }, 30_000);
  });

  describe("the text guards CI failed on (#848), each woken by its own inputs", () => {
    const guards = (changed: string[]) =>
      plan(changed, [])
        .extras.filter((e) => e.rule === "textGuards")
        .map((e) => e.file)
        .sort();
    const whys = (changed: string[]) =>
      plan(changed, [])
        .extras.filter((e) => e.rule === "textGuards")
        .map((e) => [e.file, e.why]);

    it("names three tracked guards", () => {
      expect([...TEXT_GUARDS].sort()).toEqual([
        "test/docs-flags.test.ts",
        "test/lint-fix-texts.test.ts",
        "test/opaque-literal-guard.test.ts",
      ]);
      expect([OPAQUE_GUARD, DOCS_FLAGS, FIX_TEXTS].sort()).toEqual([...TEXT_GUARDS].sort());
      for (const f of TEXT_GUARDS) expect(files).toContain(f);
    }, 30_000);

    it("reads each module once across ranking, helpers, text guards and offline checks", async () => {
      await withTmpDir((dir) => {
        const module = "src/message.ts";
        const helper = "test/helper.ts";
        const suite = "test/tools-room.test.ts";
        const tree: Record<string, string> = {
          ...Object.fromEntries(ALWAYS_GUARDS.map((f: string) => [f, ""])),
          [module]: 'export const result = { message: "room" };',
          [helper]: 'import "../src/message.js"; import "../src/old.js";',
          [FIX_TEXTS]: 'import "./helper.js";',
          [suite]: 'import "./helper.js";',
          "tools/room/check.mjs": 'import "../../src/message.js";',
          "src/index.ts": 'export * from "./message.js";',
        };
        for (const [file, text] of Object.entries(tree)) {
          mkdirSync(dirname(join(dir, file)), { recursive: true });
          writeFileSync(join(dir, file), text);
        }
        const inventory = Object.keys(tree);
        const reads = new Map<string, number>();
        const snapshot = selectionInputs(dir, inventory, (file: string) => {
          reads.set(file, (reads.get(file) ?? 0) + 1);
          return readFileSync(file, "utf8");
        });
        const changed = [module];
        const related = nearestTests(dir, changed, [], snapshot);
        const imports = snapshot.specs(helper);
        expect(imports).toEqual(["../src/message.js", "../src/old.js"]);
        expect(related).toEqual([FIX_TEXTS, suite]);
        const p = planTests({ ROOT: dir, files: inventory, related, changed, inputs: snapshot });
        expect(p.picked).toEqual(expect.arrayContaining([FIX_TEXTS, suite]));
        expect(p.tools.run[0].why).toContain(module);
        expect(snapshot.specs(helper)).toBe(imports);
        // The deleted path counts only in the walk that was given the deletion.
        expect(nearestTests(dir, [], ["src/old.ts"], snapshot)).toEqual([FIX_TEXTS, suite]);
        expect(nearestTests(dir, ["src/old.ts"], [], snapshot)).toEqual([]);
        expect(composesFixText(dir, module, snapshot)).toContain("message:");
        for (const f of inventory) expect(reads.get(join(dir, f)), f).toBe(1);
      });
    }, 5_000);

    it("sees rewritten helper imports on the next selection in the same tree", async () => {
      await withTmpDir((dir) => {
        mkdirSync(join(dir, "test"));
        mkdirSync(join(dir, "src"));
        writeFileSync(join(dir, FIX_TEXTS), 'import "./helper.js";');
        const helper = join(dir, "test/helper.ts");
        const file = "src/message.ts";
        writeFileSync(join(dir, file), 'export const result = { hint: "room" };');
        writeFileSync(helper, 'import "../src/message.js";');
        expect(composesFixText(dir, file)).toContain("hint:");
        writeFileSync(helper, 'import "../src/missing.js";');
        expect(composesFixText(dir, file)).toBeUndefined();
        const snapshot = selectionInputs(dir);
        const missing = "src/missing.ts";
        expect([...guardImports(dir, "test/helper.ts", new Set([missing]), snapshot)]).toEqual([missing]);
        expect([...guardImports(dir, "test/helper.ts", null, snapshot)]).toEqual([]);
      });
    });

    // Each source now also runs sample discovery. Give Vitest a turn after each independent plan.
    const fixTexts = (f: string) => whys([f]).filter(([file]) => file === FIX_TEXTS);
    it.each([
      "src/error-catalog.ts",
      "src/error-catalog-fixes.ts",
      "src/error-catalog-fixes-intent.ts",
      "src/error-catalog/layout.ts",
    ])(
      "lint-fix-texts: the catalogue at %s (also wakes the opaque guard, RR.16 (5))",
      (f) => {
        expect(fixTexts(f), f).toEqual([[FIX_TEXTS, `the error catalogue changed (${f})`]]);
      },
      10_000,
    );

    it("lint-fix-texts: both fix producers", () => {
      const producers = whys(["src/fix-producers.ts"]);
      expect(producers.map(([f]) => f)).toEqual([FIX_TEXTS]);
      expect(guards(["src/lint-fix-producers.ts"])).toEqual([FIX_TEXTS]);
      expect(producers).toEqual([[FIX_TEXTS, "the fix producers changed (src/fix-producers.ts)"]]);
    }, 30_000);

    it("a CHANGELOG-only or docs/backlog.md-only change pulls none of them", () => {
      expect(guards(["CHANGELOG.md"])).toEqual([]);
      expect(guards(["docs/backlog.md"])).toEqual([]);
    }, 30_000);

    it("docs-flags: exactly the pages its text names, read from the test, not retyped", () => {
      const reads = docsFlagsReads(ROOT, files) as Set<string>;
      expect(reads.has("docs/language-reference.md")).toBe(true);
      expect(reads.has("skills/archlang/SKILL.md")).toBe(true);
      expect(reads.has("docs/backlog.md")).toBe(false);
      expect(reads.has("canary.md")).toBe(false);
      expect(guards(["docs/language-reference.md"])).toEqual([DOCS_FLAGS]);
      expect(guards(["docs-site/index.md"])).toEqual([DOCS_FLAGS]);
      expect(whys(["docs-site/index.md"])).toEqual([
        [DOCS_FLAGS, `a page ${DOCS_FLAGS} reads changed (docs-site/index.md)`],
      ]);
    }, 30_000);

    it("opaque-literal-guard: .gitleaksignore and every path it names, inside test/ or not", () => {
      expect(guards([".gitleaksignore"])).toEqual([OPAQUE_GUARD]);
      expect(whys([".gitleaks.toml"])).toEqual([[OPAQUE_GUARD, "the gitleaks config changed (.gitleaks.toml)"]]);
      const excluded = [...(gitleaksExcluded(ROOT) as Set<string>)];
      const inTest = excluded.find((f) => f.startsWith("test/") && f.endsWith(".test.ts"));
      const outside = excluded.find((f) => !f.startsWith("test/"));
      expect(inTest).toBeDefined();
      expect(outside).toBeDefined();
      expect(guards([inTest!])).toEqual([OPAQUE_GUARD]);
      expect(guards([outside!])).toEqual([OPAQUE_GUARD]);
      expect(whys([outside!])).toEqual([[OPAQUE_GUARD, `a file .gitleaksignore names changed (${outside})`]]);
    }, 30_000);

    // RR.16: one case per follow-up from #867's reviews.
    it("RR.16 (1): docs-flags wakes on src/manifest.ts, the module it imports, read from its text", () => {
      expect(whys(["src/manifest.ts"])).toEqual([
        [DOCS_FLAGS, `a module ${DOCS_FLAGS} imports changed (src/manifest.ts)`],
      ]);
      expect([...(guardImports(ROOT, DOCS_FLAGS) as Set<string>)]).toContain("src/manifest.ts");
    }, 30_000);

    it("RR.16 (2): docs-flags reads every quoted page on disk plus every skill, a skill it never quotes too", () => {
      // A differently-shaped derivation: the files on disk (not git's list) and `readdirSync`, not a regex.
      const text = readFileSync(join(ROOT, DOCS_FLAGS), "utf8");
      const quoted = [...text.matchAll(/"([^"\n]+)"/g)]
        .map((m) => m[1]!)
        .filter((l) => existsSync(join(ROOT, l)) && statSync(join(ROOT, l)).isFile());
      const skills = readdirSync(join(ROOT, "skills")).map((d) => `skills/${d}/SKILL.md`);
      const expected = [...new Set([...quoted, ...skills])].sort();
      expect([...(docsFlagsReads(ROOT, files) as Set<string>)].sort()).toEqual(expected);
      const unquoted = skills.find((s) => !text.includes(`"${s}"`));
      expect(unquoted, "a skill docs-flags reads only through readdirSync").toBeDefined();
      expect(guards([unquoted!])).toEqual([DOCS_FLAGS]);
    }, 30_000);

    it("RR.16 (3): an ordinary src/ change wakes none of them", () => {
      // Modules that compose no message, fix or hint text (a `message:`-building one wakes lint-fix-texts, (4)).
      const ordinary = ["src/axes.ts", "src/chrome-layout.ts", "src/compile-work.ts", "src/cursor.ts", "src/doc.ts"];
      for (const f of ordinary) {
        expect(files, f).toContain(f);
        expect(composesFixText(ROOT, f, inputs), f).toBeUndefined();
        expect(guards([f]), f).toEqual([]);
      }
      // Ceiling: of every src/**/*.ts, the share whose own change wakes lint-fix-texts by its trigger stays
      // under half (measured 120/286 when the import-closure and comment-line narrowings landed).
      const src = files.filter((f) => f.startsWith("src/") && f.endsWith(".ts"));
      const ctx = { excluded: new Set(), docs: new Set(), root: ROOT, inputs };
      const woken = src.filter((f) => textGuardTrigger(FIX_TEXTS, f, ctx) !== undefined);
      console.info(`lint-fix-texts wakes for ${woken.length}/${src.length} src/**/*.ts`);
      expect(woken.length / src.length).toBeLessThan(0.5);
    }, 30_000);

    it.each([
      ["src/elements/door.ts", "a module with a `message:` property"],
      ["src/elements/furniture.ts", "a module with a `message:` property"],
      ["src/keep.ts", "a module with a `message:` property"],
      ["src/lock.ts", "a module with a `message:` property"],
      ["src/diagnostics.ts", "a module with a `message:` property"],
      // In the closure since the core's index exports it (RM9.137).
      ["src/while-fix.ts", "a module with a `message:` property"],
      ["src/lint/element-phrases.ts", "a module whose header names message text"],
    ] as const)(
      "RR.16 (4): lint-fix-texts wakes when %s composes fix text",
      (f, why) => {
        expect(files, f).toContain(f);
        expect(fixTexts(f), f).toEqual([[FIX_TEXTS, `${why} changed (${f})`]]);
      },
      10_000,
    );

    it.each([
      // Element modules that draw or register but compose no text wake nothing.
      "src/elements/glyphs-bath.ts",
      "src/elements/index.ts",
      "src/elements/defs.ts",
      // Outside the guard's transitive import closure (src/cli/*), or `message:` only in
      // doc-comment prose (src/lint/ruleset.ts): no trigger.
      "src/cli/io.ts",
      "src/cli/link.ts",
      "src/lint/ruleset.ts",
    ])(
      "RR.16 (4): %s composes no fix text for the guard",
      (f) => {
        expect(files, f).toContain(f);
        expect(composesFixText(ROOT, f, inputs), f).toBeUndefined();
        expect(guards([f]), f).not.toContain(FIX_TEXTS);
      },
      10_000,
    );

    it("RR.16 (4): no source to read", () => {
      expect(composesFixText(ROOT, "CHANGELOG.md", inputs)).toBeUndefined();
      expect(composesFixText(ROOT, "src/no-such-module.ts", inputs)).toBeUndefined();
    });

    it("RR.16 (5): opaque-literal-guard wakes on the published IndexNow key and on the error catalogue", () => {
      const key = files.find((f) => /^docs-site\/public\/[0-9a-f]{32}\.txt$/.test(f));
      expect(key).toBeDefined();
      expect(whys([key!])).toEqual([[OPAQUE_GUARD, `the published IndexNow key changed (${key})`]]);
      expect(guards(["docs-site/public/robots.txt"])).toEqual([]);
      for (const f of [
        "src/error-catalog.ts",
        "src/error-catalog-fixes.ts",
        "src/error-catalog-fixes-intent.ts",
        "src/error-catalog/layout.ts",
      ]) {
        expect(files, f).toContain(f);
        expect(guards([f]), f).toEqual([FIX_TEXTS, OPAQUE_GUARD].sort());
      }
    }, 30_000);

    it("RR.16 (6): a page deleted or renamed away still wakes docs-flags", () => {
      const page = "docs/says-no.md";
      const without = files.filter((f) => f !== page);
      const gone = (changed: string[]) =>
        (planTests({ ROOT, changed, files: without, related: [], gone: [page], inputs }) as { extras: Pick[] }).extras
          .filter((e) => e.rule === "textGuards")
          .map((e) => [e.file, e.why]);
      expect(gone([])).toEqual([[DOCS_FLAGS, `a page ${DOCS_FLAGS} reads changed (${page})`]]);
      expect(gone(["docs/says-no-renamed.md"])).toEqual([[DOCS_FLAGS, `a page ${DOCS_FLAGS} reads changed (${page})`]]);
    }, 30_000);

    it("leaves them all out for a change that is no guard's input", () => {
      const none = ["test/cache.test.ts", "examples/README.md", "docs/backlog.md", "CHANGELOG.md", "package.json"];
      for (const f of none) expect(guards([f]), f).toEqual([]);
      expect(guards(none)).toEqual([]);
    }, 30_000);
  });

  describe("the .gitleaksignore reader (temp tree)", () => {
    let dir = "";
    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), "gate-gitleaks-"));
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it("is empty and wakes nothing when the file cannot be read", () => {
      expect([...(gitleaksExcluded(dir) as Set<string>)]).toEqual([]);
      expect(textGuards(dir, ["paper/a.json"], [OPAQUE_GUARD])).toEqual([]);
    });

    it("parses fingerprints once, normalises backslashes, and wakes the guard for a non-test path", () => {
      const text =
        "# header\n\nc1:paper\\x\\y.json:generic-api-key:3\nc2:test/a.test.ts:generic-api-key:9\nc3:test/a.test.ts:r:1\n";
      expect(fingerprintPaths(text)).toEqual(["paper\\x\\y.json", "test/a.test.ts"]);
      writeFileSync(join(dir, ".gitleaksignore"), text);
      expect([...(gitleaksExcluded(dir) as Set<string>)].sort()).toEqual(["paper/x/y.json", "test/a.test.ts"]);
      expect(textGuards(dir, ["paper/x/y.json"], [OPAQUE_GUARD])).toEqual([
        { file: OPAQUE_GUARD, why: "a file .gitleaksignore names changed (paper/x/y.json)" },
      ]);
      expect(
        textGuardTrigger(OPAQUE_GUARD, "paper/x/z.json", { excluded: new Set(["paper/x/y.json"]), docs: new Set() }),
      ).toBeUndefined();
    });
  });

  it("an extra the capped list already holds is listed once", () => {
    const p = plan(["test/cache.test.ts"], ["test/cache.test.ts", "test/no-cli-spawn.test.ts"]);
    expect(p.picked.filter((f) => f === "test/no-cli-spawn.test.ts")).toHaveLength(1);
    expect(p.extras.map((e) => e.file)).not.toContain("test/no-cli-spawn.test.ts");
  }, 30_000);
});

// The table counts each file's import and collect time, so a file costs more seconds than the test-time
// table gave it, and the next refresh moves every row by run-to-run noise (runners differ by up to 1.3x).
// The budgets were rescaled so the gate still picks what the test-time table's 15 / 10 / 5 s picked
// (`BUDGET_PICKS`). Sweep scanner prices in hundredths as the picks can change between endpoints.
//
// The table is a FROZEN copy, not the live tree: every source-tree scanner (its roots and seconds), every
// test named after the `BUDGET_PICKS` modules, and every corpus pin `src/lint.ts` reaches, taken from
// `test/.durations.json` and the tree when the budgets were first set (null: not in the record). Read live,
// these cases failed unrelated PRs that added or re-timed a test. What they pin is the budgets and ranking in
// `scripts/gate-select.mjs`, which wakes this file; the real table is checked where it changes, by
// `scripts/gen-test-durations.mjs` (`budgetMisses`). When `NAMED_MAX_SECS` and `PIN_SECS` were raised for
// slower real tests (RM-D417) the copy stayed, so its picks sit well inside them: the two values are pinned
// by equality instead. Refresh the copy only with a deliberate budget change.
const FROZEN_SCANNERS: [string, string[], number | null][] = [
  ["agent-docs-gate", [".claude"], 0.2],
  ["algebra-leaf", ["src"], 0.6],
  ["cli-io-seam", ["src"], 0.1],
  ["core-no-3d", ["src"], 3.3],
  ["dataset", ["eval", "src"], 20.2],
  ["docs-fences", ["scripts", "src", "test"], 1.2],
  ["docs-flags", [".claude"], 0.6],
  ["docs-page-meta", ["scripts", "src", "test"], 0.2],
  ["docs-sync-list", ["scripts", "src"], 0.2],
  ["explain", ["src"], 0.8],
  ["fast-check-policy", ["test"], 0.3],
  ["file-url-paths", ["scripts"], 0.3],
  ["instruction-budget", [".claude"], 0.1],
  ["iso-camera", ["src"], 0.1],
  ["lint-provenance", ["src"], 5],
  ["meter-headers", ["src"], 0.2],
  ["module-map", ["src"], 0.4],
  ["new-families-byte-identity", ["eval", "src", "test"], 19.7],
  ["no-cli-spawn", ["test"], 0.2],
  ["no-clock-assertions", ["test"], 1.2],
  ["no-duplicate-helpers", ["src", "test"], null],
  ["no-dynamic-code", ["eval", "scripts", "src", "test"], null],
  ["no-import-side-effects", ["src"], 2.8],
  ["no-replace-chain-escapers", [".claude", "eval", "scripts", "src"], 0.2],
  ["no-value-cycles", ["src"], 0.3],
  ["pure-guard", ["src"], 3.4],
  ["sequencer", ["test"], 0.7],
  ["sheet-text", ["src"], 2.8],
  ["task-skills", [".claude", "scripts", "src"], 0.6],
  ["test-index", ["scripts", "src", "test"], 0.5],
  ["vocabulary-equivalence", ["eval"], 3.7],
];
const FROZEN_NAMED: [string, number][] = [
  ["clause-order-byte-identity", 24.3],
  ["furniture-footprint", 0.9],
  ["footprint-any-placement", 23],
  ["emit-opening-oracle", 0.9],
  ["opening", 1],
  ["opening-host-on-edge", 4.1],
  ["opening-tags-corpus", 4.9],
  ["window-opening-fix-charge", 5.5],
  ["joinery", 0.3],
  ["joinery-oracle", 3.1],
  ["joinery-split-oracle", 3.5],
  ["joinery-split", 7.2],
  ["joinery-pipeline", 7.9],
  ["lint-room-contents", 10.6],
];
const FROZEN_PINS: [string, number | null][] = [
  ["section", 0.9],
  ["lint-rule-order", 1],
  ["packages/archlang-3d/test/supersample.test.ts", 1.1],
  ["packages/archlang-3d/test/glb.test.ts", 1.4],
  ["block-stair-frames", 2],
  ["plan-json-dropped", 2],
  ["packages/archlang-3d/test/browser-safety.test.ts", 2.1],
  ["keep-digests", 2.3],
  ["agent-gallery", 2.5],
  ["block-stair-landing", 2.5],
  ["nav-grid-residual", 2.5],
  ["plan-json-roundtrip-law", 2.8],
  ["sheet-text", 2.8],
  ["export-dxf", 3.7],
  ["plan-json", 3.8],
  ["double-door-byte-identity", 4],
  ["keep", 4.8],
  ["circulation-unmeasured", 5],
  ["corner-window", 5],
  ["label-symbol-ink", 5],
  ["plan-json-malformed", 5],
  ["packages/archlang-3d/test/mesh.test.ts", 6.2],
  ["label-placement-oracle", 6.4],
  ["playground/test/glb-export.test.ts", 6.7],
  ["drawing-only", 6.9],
  ["cli-theme", 7.3],
  ["packages/archlang-3d/test/replay.test.ts", 7.6],
  ["gate-select", 8.5],
  ["rectilinear-rooms", 8.5],
  ["describe-facts", 8.9],
  ["open-crossing", 8.9],
  ["while-byte-identity", 9],
  ["equivariance-storeys-scene", 9.2],
  ["equivariance-fuzz", 9.4],
  ["block-stair-lint", 9.5],
  ["silent-accepts", 10.1],
  ["af9-byte-identity", 10.5],
  ["import-module-lets", 10.7],
  ["rectilinear-rooms-byte-identity", 10.7],
  ["lint-coverage", 10.9],
  ["cli-preview-review", 11.1],
  ["datum-ground-byte-identity", 11.2],
  ["taste", 11.8],
  ["finish-levels", 12.1],
  ["export-dxf-blocks", 12.5],
  ["symmetry", 13.6],
  ["corner-window-byte-identity", 14.1],
  ["equivariance-storeys", 14.2],
  ["block-stair-byte-identity", 14.8],
  ["height-byte-identity", 15],
  ["describe-stairs", 15.2],
  ["shared-grid-byte-identity", 15.9],
  ["sheet-text-byte-identity", 16],
  ["label-fit", 16.1],
  ["rm89-families-byte-identity", 17.3],
  ["legend-all-byte-identity", 17.4],
  ["void-rail-byte-identity", 17.4],
  ["describe-depends", 17.9],
  ["rectilinear-sides", 17.9],
  ["equivariance-storeys-scaled", 18],
  ["window-kinds-byte-identity", 19],
  ["new-families-byte-identity", 19.7],
  ["gaps-byte-identity", 20.7],
  ["equivariance-storeys-head", 21.2],
  ["clause-order-byte-identity", 24.3],
  ["lint-summary", 24.8],
  ["next", 24.9],
  ["equivariance-scene", 27.8],
  ["stages", 31.4],
  ["cli-plan-json-roundtrip", 37.6],
  ["equivariance-corpus", 39.6],
  ["keep-byte-identity", 41.6],
  ["finish", 46.1],
  ["cli-validate-next", 46.8],
  ["finish-furnish", 47.7],
  ["floor-materials-byte-identity", 51.2],
  ["taste-invisible", 51.4],
  ["rendered-theme", 51.7],
  ["taste-digests", 53.8],
  ["slab-clear-byte-identity", 55.2],
  ["no-duplicate-helpers", null],
];

describe("the picks survive a table 1.3 times costlier (a frozen table and file list)", () => {
  const T = (n: string) => (n.includes("/") ? n : `test/${n}.test.ts`);
  const frozen: Record<string, number> = {};
  const scaled = (k: number) =>
    Object.fromEntries(Object.entries(frozen).map(([f, s]) => [f, Math.round(s * k * 10) / 10])) as Record<
      string,
      number
    >;
  // The scanners as stub test files on a temp tree: each lists and reads exactly its frozen roots.
  let dir = "";
  const files = FROZEN_SCANNERS.map(([n]) => T(n));
  beforeAll(() => {
    for (const [n, , s] of FROZEN_SCANNERS) if (s !== null) frozen[T(n)] = s;
    for (const [n, s] of [...FROZEN_NAMED, ...FROZEN_PINS]) if (s !== null) frozen[T(n)] = s;
    dir = mkdtempSync(join(tmpdir(), "gate-frozen-"));
    mkdirSync(join(dir, "test"), { recursive: true });
    for (const [n, roots] of FROZEN_SCANNERS) {
      const body = roots.map((r) => `readdirSync("${r}").map((f) => readFileSync(f));`).join("\n");
      writeFileSync(join(dir, T(n)), `import { readdirSync, readFileSync } from "node:fs";\n${body}\n`);
    }
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const scanners = (changed: string[], d: Record<string, number>) =>
    files_(treeGuards(dir, changed, files, TREE_MAX_FILES, TREE_MAX_SECS, d));

  it("the stubs scan exactly their frozen roots", () => {
    for (const [n, roots] of FROZEN_SCANNERS)
      expect([...scannedTrees(readFileSync(join(dir, T(n)), "utf8"), T(n))].sort(), n).toEqual(roots);
  });
  // Independent expectations for the historical calibration, including roots no longer
  // offered by today's tree. A removed production pick must still fail the equality check.
  const SCANNERS: [string, string[], string[], Record<string, number>?][] = [
    [
      "src/",
      ["src/lint.ts"],
      [
        "pure-guard",
        "core-no-3d",
        "no-import-side-effects",
        "sheet-text",
        "lint-provenance",
        "dataset",
        "docs-fences",
        "no-replace-chain-escapers",
      ],
    ],
    ["test/", ["test/cache.test.ts"], ["no-clock-assertions", "docs-fences", "no-cli-spawn"]],
    ["eval/", ["eval/l2-run.ts"], ["vocabulary-equivalence", "dataset", "no-replace-chain-escapers"]],
    [
      "five-tree",
      [
        "src/lint.ts",
        "test/cache.test.ts",
        "scripts/gen-module-map.ts",
        "eval/l2-run.ts",
        ".claude/hooks/local-gate.mjs",
      ],
      [
        "pure-guard",
        "core-no-3d",
        "no-import-side-effects",
        "sheet-text",
        "lint-provenance",
        "vocabulary-equivalence",
        "no-clock-assertions",
        "dataset",
        "docs-fences",
        "no-replace-chain-escapers",
      ],
      { dataset: 1.26 },
    ],
  ];
  const NAMED: [string, string][] = [
    ["src/clause-order.ts", "clause-order-byte-identity"],
    ["src/lint/rules/footprint.ts", "footprint-any-placement"],
    ["src/elements/opening.ts", "window-opening-fix-charge"],
    ["src/geometry/joinery.ts", "joinery-pipeline"],
    ["src/lint/rules/room-contents.ts", "lint-room-contents"],
  ];
  const PINS = [
    "keep-digests",
    "nav-grid-residual",
    "block-stair-frames",
    "plan-json-dropped",
    "packages/archlang-3d/test/browser-safety.test.ts",
  ];
  const PINS_3D = [
    "packages/archlang-3d/test/mesh.test.ts",
    "packages/archlang-3d/test/outdoor-steps.test.ts",
    "packages/archlang-3d/test/replay.test.ts",
    "packages/archlang-3d/test/roof-plan-drawing.test.ts",
    "packages/archlang-3d/test/site-ground.test.ts",
    "packages/archlang-3d/test/slab-cut.test.ts",
  ];
  const named = FROZEN_NAMED.map(([n]) => T(n));
  // Every frozen pin pins its output and is reached from `src/lint.ts`: that is how the copy was taken.
  const pinGuards = FROZEN_PINS.map(([n]) => ({ file: T(n), pins: true }));
  const related = pinGuards.map((g) => g.file);
  const misses = (durations: Record<string, number>): string[] =>
    budgetMisses({ ROOT: dir, files: [...files, ...named], durations, related, exampleGuards: pinGuards });

  it("the raised budgets keep their values: the real table needs them, the frozen one does not show it", () => {
    expect([TREE_FREE_SECS, TREE_MAX_SECS, NAMED_MAX_SECS, PIN_SECS]).toEqual([1, 55, 50, 35]);
  });

  it("compares the refresh picks to independent expectations, including every trigger", () => {
    expect(BUDGET_PICKS).toEqual({
      scanners: SCANNERS,
      named: NAMED,
      pins: PINS,
      pinsFrom: "src/lint.ts",
      pins3d: PINS_3D,
      pins3dFrom: "src/geometry/joinery.ts",
    });
    expect(SCANNERS).not.toBe(BUDGET_PICKS.scanners);
    expect(NAMED).not.toBe(BUDGET_PICKS.named);
    expect(PINS).not.toBe(BUDGET_PICKS.pins);
    expect(PINS_3D).not.toBe(BUDGET_PICKS.pins3d);
  });

  it("budgetMisses (the refresh's live check) finds nothing on the frozen table at any scale", () => {
    expect(BUDGET_SCALES).toEqual([1, 1.3]);
    expect(misses(frozen)).toEqual([]);
  });

  it("budgetMisses names each pick a costlier table cuts, with its budget, and skips one the tree lacks", () => {
    const got = misses({ ...frozen, [T("dataset")]: 40, [T("keep-digests")]: 25, [T("lint-room-contents")]: 40 });
    const cut = (trigger: string, scales: string) =>
      `${scales}: test/dataset.test.ts, a scanner the ${trigger} change set wakes, no longer fits TREE_MAX_SECS (55 s) within TREE_MAX_FILES (36)`;
    expect(got.filter((m) => m.includes("test/dataset.test.ts"))).toEqual([
      cut("src/", "x1–x1.3"),
      cut("eval/", "x1.26–x1.3"),
      cut("five-tree", "x1–x1.26"),
    ]);
    expect(got).toContain(
      `x1: test/keep-digests.test.ts, a corpus pin a src/lint.ts change reaches, no longer fits PIN_SECS (${PIN_SECS} s)`,
    );
    expect(got.some((m) => m.startsWith("x1.3: test/lint-room-contents.test.ts, named after"))).toBe(true);
    const gone: string[] = budgetMisses({
      ROOT: dir,
      files: files.filter((f) => f !== T("dataset")),
      durations: { ...frozen, [T("dataset")]: 40 },
      related,
      exampleGuards: pinGuards,
    });
    expect(gone.filter((m) => m.includes("dataset"))).toEqual([]);
  });

  it("budgetMisses reports the always-run guards once they pass their seconds", () => {
    const at = (secs: number) =>
      misses({ ...frozen, ...Object.fromEntries(ALWAYS_GUARDS.map((f: string) => [f, secs])) });
    expect(at(1.5).filter((m) => m.includes("always-run"))).toEqual([]);
    expect(at(1.9)).toContain(`x1.3: the always-run guards cost 12.5 s, over ALWAYS_MAX_SECS (${ALWAYS_MAX_SECS} s)`);
  });

  it("the refresh reports uncalibrated losses and the exemption without failing required picks", () => {
    const repo = mkdtempSync(join(dir, "refresh-"));
    gitIn(repo)("init", "-q");
    mkdirSync(join(repo, "test"));
    for (const f of files) copyFileSync(join(dir, f), join(repo, f));
    // Changing every path wakes test/ and packages/ together. The extra scan takes
    // the total from 51.6 s at 1x to over 55 s at 1.07x, before the eval/ loss.
    mkdirSync(join(repo, "packages"));
    writeFileSync(join(repo, "packages/x.ts"), "");
    writeFileSync(join(repo, T("package-scan")), 'readdirSync("packages").map(f => readFileSync(f));');
    writeFileSync(join(repo, "test/.durations.json"), JSON.stringify({ ...frozen, [T("package-scan")]: 29.5 }));
    const out = execFileSync(process.execPath, [join(ROOT, "scripts/gen-test-durations.mjs"), "--check"], {
      cwd: repo,
      encoding: "utf8",
    });
    expect(out).toContain("budget exemption: five-tree test/dataset.test.ts at x1.27–x1.3 (required through x1.26)");
    expect(out.split("\n").filter((line) => line.startsWith("budget info: "))).toEqual([
      "budget info: eval/ test/new-families-byte-identity.test.ts picked at x1, omitted at x1.27–x1.3",
      "budget info: five-tree test/explain.test.ts picked at x1, omitted at x1.24–x1.3",
      "budget info: all-paths test/new-families-byte-identity.test.ts picked at x1, omitted at x1.07–x1.3",
    ]);
    expect(out).toContain("budget check: all required picks fit at their checked scales");
    expect(out).not.toContain("every BUDGET_PICKS pick fits");
  }, 30_000);

  describe("more candidates than file slots", () => {
    const crowd = Array.from({ length: TREE_MAX_FILES }, (_, i) => T(`cheap-${i}`)).sort();
    beforeAll(() => {
      for (const f of crowd) writeFileSync(join(dir, f), 'readdirSync("src").map(f => readFileSync(f));');
    });

    it("keeps pure-guard on both sides of 1 s and releases its slot only when over budget", () => {
      const dedicated = T("pure-guard");
      const take = (secs: number) =>
        files_(
          treeGuards(dir, ["src/x.ts"], [...crowd, dedicated], TREE_MAX_FILES, TREE_MAX_SECS, { [dedicated]: secs }),
        );
      for (const s of [0.9, 1, 55]) expect(take(s), String(s)).toEqual([...crowd.slice(0, -1), dedicated]);
      expect(take(55.1)).toEqual(crowd);
    });

    it("protects the whole calibrated group, including free multi-tree scans, even with no seconds left", () => {
      const calibrated = [...new Set(SCANNERS.flatMap(([, , want]) => want.map(T)))];
      const prices = Object.fromEntries(calibrated.map((f) => [f, 0.9]));
      const changed = SCANNERS.find(([name]) => name === "five-tree")![1];
      const got = files_(treeGuards(dir, changed, [...crowd, ...calibrated], TREE_MAX_FILES, 0, prices));
      expect(got).toContain(T("no-replace-chain-escapers"));
      expect(got).toContain(T("no-cli-spawn"));
      expect(got.sort()).toEqual([...calibrated, ...crowd.slice(0, -calibrated.length)].sort());
    });

    it("keeps gaps in a file's loss ranges when a released slot changes hands", () => {
      const small = T("sheet-text");
      const large = T("pure-guard");
      const estimated = crowd.at(-2)!;
      const measured = crowd.at(-1)!;
      const candidates = [...crowd, small, large];
      const prices = {
        ...Object.fromEntries(crowd.slice(0, -2).map((f) => [f, 0.1])),
        [measured]: 0.4,
        [small]: 2,
        [large]: 50,
      };
      // At 1.06x the two paid scans reach 55.1 s. At 1.13x the 0.4 s file rounds to
      // the unrecorded file's 0.5 s, so the earlier name takes the released slot.
      for (let i = 100; i <= 130; i++) {
        const d = Object.fromEntries(Object.entries(prices).map(([f, secs]) => [f, Math.round((secs * i) / 10) / 10]));
        const got = files_(treeGuards(dir, ["src/x.ts"], candidates, TREE_MAX_FILES, TREE_MAX_SECS, d));
        const lost = i < 106 ? [estimated, measured] : [i < 113 ? estimated : measured, large];
        expect(
          candidates.filter((f) => !got.includes(f)),
          String(i),
        ).toEqual(lost);
      }
      const cuts = budgetMisses({ ROOT: dir, files: candidates, durations: prices, related: [], exampleGuards: [] });
      expect(cuts).toEqual(
        ["src/", "five-tree"].flatMap((trigger) => [
          `x1–x1.12: ${estimated}, a sub-second scanner the ${trigger} change set wakes, is cut`,
          `x1–x1.05, x1.13–x1.3: ${measured}, a sub-second scanner the ${trigger} change set wakes, is cut`,
          `x1.06–x1.3: ${large}, a scanner the ${trigger} change set wakes, no longer fits TREE_MAX_SECS (55 s) within TREE_MAX_FILES (36)`,
        ]),
      );
    });
  });

  // First hundredth at which each loss persists. Include uncalibrated scans and those crossing 1 s.
  const drops: Record<string, Record<string, number>> = {
    "src/": { "new-families-byte-identity": 100 },
    "test/": {},
    "eval/": { "new-families-byte-identity": 127 },
    "five-tree": { "new-families-byte-identity": 100, explain: 124, dataset: 127 },
  };
  for (let i = 100; i <= 130; i++) {
    const k = i / 100;
    it(`x${k}: exact scanner selection for each change set, including every loss`, () => {
      const d = scaled(k);
      for (const [name, changed, want] of SCANNERS) {
        const got = scanners(changed, d);
        // Sum in integer tenths independently. Above 55 s the largest calibrated scan gives way.
        const costs = want.map((n) => Math.round(d[T(n)]! * 10));
        const tenths = costs.reduce((sum, t) => sum + (t >= 10 ? t : 0), 0);
        const overflow = name === "five-tree" && i >= 127;
        expect(tenths > 550, name).toBe(overflow);
        if (overflow) expect(got).not.toContain(T("dataset"));
        expect(got, name).toEqual(expect.arrayContaining(want.filter((n) => !overflow || n !== "dataset").map(T)));
        // Derive every candidate from the frozen roots, independently of discovery and ranking.
        const offered = FROZEN_SCANNERS.filter(
          ([n, roots]) =>
            n !== "no-duplicate-helpers" && // always run, outside the scanner cap
            roots.some((root) => changed.some((f) => f.startsWith(`${root}/`))),
        );
        const candidates = offered.map(([n]) => T(n));
        const lost = Object.entries(drops[name]!)
          .filter(([, first]) => i >= first)
          .map(([n]) => T(n));
        expect(candidates.filter((f) => !got.includes(f)).sort(), name).toEqual(lost.sort());
        expect(got.slice().sort(), name).toEqual(candidates.filter((f) => !lost.includes(f)).sort());
        const free = candidates.filter((f) => (d[f] ?? 0.5) < 1);
        expect(free.length, name).toBeGreaterThan(0);
        expect(got, name).toEqual(expect.arrayContaining(free));
        if (BUDGET_SCALES.includes(k)) {
          const all = treeGuards(dir, changed, files, 1000, 0, d) as Pick[];
          expect(files_(all).sort(), name).toEqual(free.sort());
        }
      }
    });

    if (!BUDGET_SCALES.includes(k)) continue;
    it(`x${k}: the named tests and the corpus pins`, () => {
      const d = scaled(k);
      for (const [mod, test] of NAMED) expect(files_(namedTests([mod], named, d)), mod).toContain(T(test));
      const pins = files_(corpusPins(pinGuards, related, PIN_SECS, d));
      expect(pins).toEqual(expect.arrayContaining(PINS.map(T)));
    });
  }
});

describe("tests named after the subject of a change (TR62)", () => {
  const T = (name: string) => `test/${name}.test.ts`;
  const scaled = (k: number): Record<string, number> =>
    Object.fromEntries(
      Object.entries(readDurations(ROOT, inputs) as Record<string, number>).map(([f, s]) => [f, s * k]),
    );
  const plan = (changed: string[], diff = "", durations = scaled(1)) =>
    planTests({ ROOT, changed, files, related: nearest(changed), inputs, durations, diff }) as {
      picked: string[];
      extras: Pick[];
      unrun: Pick[];
      unrunSubjects: Pick[];
      unrunSamples: Pick[];
      unrun3d: Pick[];
      unrunRegressions: string[];
      tools: { cut: Pick[] };
    };
  /** A unified diff of `file` that changes its line `at` (0-based), with three lines of context. */
  const edit = (file: string, at: number): string => {
    const text = readFileSync(join(ROOT, file), "utf8").split("\n");
    const around = (a: number, b: number) => text.slice(Math.max(0, a), b).map((l) => ` ${l}`);
    const head = [`diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, "@@ -1,7 +1,7 @@"];
    return [...head, ...around(at - 3, at), `-${text[at]}`, `+${text[at]} `, ...around(at + 1, at + 4)].join("\n");
  };

  it("a change to any module of src/plan-json/ runs plan-json-malformed, on a slow table too", () => {
    const modules = files.filter((f) => /^src\/plan-json\/.*\.ts$/.test(f));
    expect(modules.length).toBeGreaterThan(3);
    for (const k of [1, Math.max(...BUDGET_SCALES)]) {
      const durations = scaled(k);
      for (const f of modules) {
        const related = nearest([f]);
        const { take, cut } = folderTests([f], related, durations) as { take: Pick[]; cut: Pick[] };
        expect(files_(take), `${f} x${k}`).toContain(T("plan-json-malformed"));
        // Of the names that only hold the folder's, the dearest may be left out.
        expect(
          files_(cut).filter((c) => c.startsWith("test/plan-json")),
          `${f} x${k}`,
        ).toEqual([]);
      }
    }
    expect(plan([modules[0] as string]).picked).toContain(T("plan-json-malformed"));
  }, 60_000);

  it("a change to a plugin line of src/ir.ts runs plugin-refusal, beside larger changes too", () => {
    const text = readFileSync(join(ROOT, "src/ir.ts"), "utf8").split("\n");
    const spots = text.flatMap((l, i) => (/plugin/i.test(l) && !l.startsWith("import") ? [i] : []));
    expect(spots.length).toBeGreaterThan(5);
    const related = nearest(["src/ir.ts"]);
    const slow = scaled(Math.max(...BUDGET_SCALES));
    for (const at of spots) {
      const { take } = lineTests(edit("src/ir.ts", at), related, slow) as { take: Pick[] };
      expect(files_(take), `src/ir.ts:${at + 1}`).toContain(T("plugin-refusal"));
    }
    // The 200 lines of another module say "opening" far more often than the one line says "plugin".
    const other = readFileSync(join(ROOT, "src/opening-relation.ts"), "utf8").split("\n").slice(0, 200);
    const head = "diff --git a/src/opening-relation.ts b/src/opening-relation.ts";
    const both = `${[head, ...other.map((l) => `+${l}`)].join("\n")}\n${edit("src/ir.ts", spots[0] as number)}`;
    const changed = ["src/ir.ts", "src/opening-relation.ts"];
    const { take } = lineTests(both, nearest(changed), slow) as { take: Pick[] };
    expect(files_(take)).toContain(T("plugin-refusal"));
    expect(plan(changed, both).picked).toContain(T("plugin-refusal"));
  }, 60_000);

  it("neither rule displaces a pick, and what does not fit is named", () => {
    const changed = ["src/ir.ts", "src/plan-json/emit.ts"].filter((f) => files.includes(f));
    expect(changed).toHaveLength(2);
    const text = readFileSync(join(ROOT, "src/ir.ts"), "utf8").split("\n");
    const diff = edit(
      "src/ir.ts",
      text.findIndex((l) => /plugins/.test(l) && !l.startsWith("import")),
    );
    const p = plan(changed, diff);
    const added = new Set(
      p.extras.filter((e) => ["folderTests", "lineTests"].includes(e.rule ?? "")).map((e) => e.file),
    );
    expect(added.size).toBeGreaterThan(1);
    for (const rule of ["folderTests", "lineTests"])
      expect(
        p.extras.some((e) => e.rule === rule),
        rule,
      ).toBe(true);
    // The new picks are the last extras, so every rule before them chose without knowing of them.
    const rules = p.extras.map((e) => ["folderTests", "lineTests"].includes(e.rule ?? ""));
    expect(rules.lastIndexOf(false)).toBeLessThan(rules.indexOf(true));
    const none = plan(changed, diff, { ...scaled(1), ...Object.fromEntries([...added].map((f) => [f, 999])) });
    const said = [...none.unrun, ...none.unrunSubjects, ...none.unrunSamples, ...none.unrun3d, ...none.tools.cut].map(
      (g) => g.file,
    );
    // Under their own heading, not among the hand-written expectations.
    const own = new Set(none.unrunSubjects.map((g) => g.file));
    expect(own.size).toBeGreaterThan(0);
    expect(
      none.unrun.filter((g) => own.has(g.file) || /^(?:named after the folder|the changed lines)/.test(g.why ?? "")),
    ).toEqual([]);
    for (const f of added) expect([...none.picked, ...said, ...none.unrunRegressions], f).toContain(f);
  }, 60_000);

  it("folderTests reads folders below src/, each with its own seconds, the nearest names first", () => {
    const tests = ["roof-a", "roof-b", "x-roof", "wall-a", "attic"].map(T);
    const secs = { [T("roof-a")]: 9, [T("roof-b")]: 1, [T("x-roof")]: 1, [T("wall-a")]: 9, [T("attic")]: 1 };
    const got = (changed: string[], max: number, held = new Set<string>()) => {
      const { take, cut } = folderTests(changed, tests, secs, held, max) as { take: Pick[]; cut: Pick[] };
      return [files_(take), files_(cut)];
    };
    expect(got(["src/roof/eaves.ts", "src/wall/face.ts"], 10)).toEqual([
      [T("roof-b"), T("roof-a"), T("wall-a")],
      [T("x-roof")],
    ]);
    expect(got(["src/roof/eaves.ts"], 10, new Set([T("roof-a")]))).toEqual([[T("roof-b"), T("x-roof")], []]);
    expect(got(["src/roof.ts", "scripts/roof/x.mjs", "src/roof/notes.md"], 10)).toEqual([[], []]);
    expect(FOLDER_SECS).toBeGreaterThan(0);
  });

  it("lineTests reads the changed lines and their context, not imports or file headers", () => {
    const tests = [
      T("plugin-a"),
      T("plugin-b"),
      T("gutter-a"),
      T("gutter-b"),
      T("single-one"),
      T("roof-a"),
      T("roof-b"),
    ];
    const many = Array.from({ length: SUBJECT_MAX + 1 }, (_, i) => T(`region-${i}`));
    const secs = Object.fromEntries([...tests, ...many].map((f) => [f, 10]));
    const got = (lines: string[], max = LINE_SECS, held = new Set<string>()) => {
      const diff = [
        "diff --git a/src/plugin.ts b/src/plugin.ts",
        "--- a/src/plugin.ts",
        "+++ b/src/plugin.ts",
        ...lines,
      ];
      const r = lineTests(diff.join("\n"), [...tests, ...many], secs, held, max) as { take: Pick[]; cut: Pick[] };
      return [files_(r.take), files_(r.cut)];
    };
    const plugins = [T("plugin-a"), T("plugin-b")];
    const gutters = [T("gutter-a"), T("gutter-b")];
    expect(got(["@@ plugin @@", "+x = 1;"])).toEqual([[], []]);
    expect(got([" const a = allPlugins;", "-x", "+y"])).toEqual([plugins, []]);
    expect(got(["+// every plugin's own"])).toEqual([plugins, []]);
    expect(got(['+import { plugins } from "./gutter.js";'])).toEqual([[], []]);
    // One test, too many tests, or a short word is no subject.
    expect(got(["+single(roof, region);"])).toEqual([[], []]);
    // The subject said more often first, its whole family before the next one's; a cut is reported.
    expect(got(["+gutter(gutter, plugin);"], 30)).toEqual([[...gutters, T("plugin-a")], [T("plugin-b")]]);
    expect(got(["+gutter(plugin);"], 20, new Set(gutters))).toEqual([plugins, []]);
    expect(lineTests("", tests, secs)).toEqual({ take: [], cut: [] });
  });

  it("check-quick.mjs hands the plan the diff of src/, uncommitted edits included", () => {
    const text = readFileSync(join(ROOT, "scripts/check-quick.mjs"), "utf8");
    const call = text.slice(text.indexOf("planTests({"));
    expect(call.slice(0, call.indexOf("});"))).toContain("diff: gitDiff(mergeBase)");
  });

  it("the four rows recorded in TR62 take no check out of the gate", () => {
    // What the table said before them. When a refresh moves one of the four, this compares the picks at its new time:
    // a red names the checks the gate would lose, which is the owner's to decide.
    const before = JSON.parse(readFileSync(join(ROOT, "test/.durations.json"), "utf8")) as Record<string, number>;
    for (const name of ["keep-measures-handed", "keep-site-entries", "merge-train", "no-argument-spread"]) {
      expect(before[T(name)], name).toBeGreaterThan(0);
      delete before[T(name)];
    }
    before[T("merge-train")] = 12.5;
    for (const changed of [
      ["src/lint.ts"],
      ["src/ir.ts"],
      ["src/keep-measure.ts"],
      ["src/index.ts", "packages/mcp/src/server.ts"],
      ["src/lint.ts", "scripts/gen-module-map.ts", "eval/l2-run.ts", ".claude/hooks/local-gate.mjs"],
    ]) {
      expect(changed.filter((f) => !files.includes(f))).toEqual([]);
      const now = new Set(plan(changed, "", readDurations(ROOT, inputs)).picked);
      const lost = plan(changed, "", before).picked.filter((f) => !now.has(f));
      expect(lost, changed.join(", ")).toEqual([]);
    }
  }, 60_000);

  it("a held price applies only while the table says the time it was held for", () => {
    for (const [file, { table, charge }] of Object.entries(
      HELD_PRICES as Record<string, { table: number; charge?: number }>,
    )) {
      expect(chargedTable({ [file]: table })).toEqual(charge === undefined ? {} : { [file]: charge });
      expect(chargedTable({ [file]: table + 1 })).toEqual({ [file]: table + 1 });
    }
  });
});
