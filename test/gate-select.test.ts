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
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  composesFixText,
  corpusPins,
  DOCS_FLAGS,
  docsFlagsReads,
  driftWanted,
  fingerprintPaths,
  FIX_TEXTS,
  generatedArtifacts,
  gitleaksExcluded,
  guardImports,
  listedTrees,
  medianSecs,
  missingBuild,
  NAMED_MAX_SECS,
  namedTests,
  OPAQUE_GUARD,
  PIN_SECS,
  planTests,
  readDurations,
  SCANNED_DIRS,
  scannedTrees,
  scanningGuards,
  TEXT_GUARDS,
  TREE_FREE_SECS,
  TREE_MAX_FILES,
  TREE_MAX_SECS,
  textGuards,
  textGuardTrigger,
  treeGuards,
  // @ts-expect-error — a zero-dep .mjs script with no type declarations.
} from "../scripts/gate-select.mjs";
import { IMPORTER_GLOBS } from "../scripts/gen-module-map.js";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { nearestTests } from "../scripts/nearest-tests.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const tracked = (): string[] =>
  execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .map((f) => f.trim().replace(/\\/g, "/"))
    .filter(Boolean);
type Pick = { file: string; secs?: number; why?: string; rule?: string };
const files_ = (l: Pick[]): string[] => l.map((g) => g.file);

describe("driftWanted", () => {
  const artifacts = generatedArtifacts(ROOT);

  it("runs for any change outside a test folder", () => {
    expect(driftWanted(["src/lint.ts"], artifacts)).toBe(true);
    expect(driftWanted(["docs/analysis.md"], artifacts)).toBe(true);
    expect(driftWanted(["test/fixtures/a.arch", "scripts/gen-doors.ts"], artifacts)).toBe(true);
  });

  it("runs for code under a test folder: module-map, surface and test-index read it", () => {
    // A test added or edited (`changed`), removed (`gone`) or renamed (both) moves module-map.md or test/INDEX.md.
    expect(driftWanted(["test/a.test.ts"], artifacts)).toBe(true);
    expect(driftWanted(["test/a.test.ts", "packages/mcp/test/b.test.ts"], artifacts)).toBe(true);
    expect(driftWanted(["test/helpers/corpus.ts"], artifacts)).toBe(true);
    for (const glob of IMPORTER_GLOBS as readonly string[]) {
      expect(driftWanted([`test/x${glob.slice(1)}`], artifacts), `${glob}: gen:module-map reads it`).toBe(true);
    }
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
  const dir = mkdtempSync(join(tmpdir(), "missing-build-"));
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
  });

  it("after a thrown error's trace (a copy in a repository with no package.json)", () => {
    const dir = mkdtempSync(join(tmpdir(), "check-quick-crash-"));
    try {
      for (const f of [
        "scripts/check-quick.mjs",
        "scripts/biome-steps.mjs",
        "scripts/gate-select.mjs",
        "scripts/nearest-tests.mjs",
        "scripts/workspaces.mjs",
        ".claude/hooks/local-gate.mjs",
      ]) {
        mkdirSync(dirname(join(dir, f)), { recursive: true });
        copyFileSync(join(ROOT, f), join(dir, f));
      }
      const git = (...args: string[]) =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], {
          cwd: dir,
          stdio: "pipe",
        });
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
  });

  it("on success (nothing changed against HEAD, or only the plan printed)", () => {
    const r = run(["--base", "HEAD", "--list", "--no-tests", "--no-drift"]);
    expect(r.status).toBe(0);
    expect(lastLine(r.stdout)).toBe("check:quick EXIT=0");
  });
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
    const corpus = `${scan}\nimport { compile } from "../src/index.js";\n${listing}`;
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

  const files = tracked();

  it("a changed test file wakes no-cli-spawn", () => {
    expect(files_(treeGuards(ROOT, ["test/cache.test.ts"], files))).toContain("test/no-cli-spawn.test.ts");
  });

  it("a changed src/ file wakes the provenance walk and the escaper-chain scan", () => {
    const got = files_(treeGuards(ROOT, ["src/cli/commands-analyze.ts"], files));
    expect(got).toContain("test/lint-provenance.test.ts");
    expect(got).toContain("test/no-replace-chain-escapers.test.ts");
  });

  it("a changed eval/ or scripts/ file wakes the escaper-chain scan, a changed docs page wakes none", () => {
    expect(files_(treeGuards(ROOT, ["eval/l2-run.ts"], files))).toContain("test/no-replace-chain-escapers.test.ts");
    expect(files_(treeGuards(ROOT, ["scripts/gen-module-map.ts"], files))).toContain(
      "test/no-replace-chain-escapers.test.ts",
    );
    expect(treeGuards(ROOT, ["docs/agents/commands.md"], files)).toEqual([]);
  });

  it("a data file under a tree wakes nothing", () => {
    expect(treeGuards(ROOT, ["src/error-catalog/rooms.json"], files)).toEqual([]);
  });

  it("on the real tree, for a change under every tree: the ceiling on files, the budget on the 1-s scanners", () => {
    const got = treeGuards(
      ROOT,
      ["src/lint.ts", "test/a.test.ts", "scripts/a.mjs", "eval/a.ts", ".claude/hooks/a.mjs"],
      files,
    ) as Pick[];
    expect(got.length).toBeLessThanOrEqual(TREE_MAX_FILES);
    const budgeted = got.filter((g) => (g.secs ?? 0) >= TREE_FREE_SECS);
    expect(budgeted.length).toBeGreaterThan(0);
    expect(budgeted.reduce((a, g) => a + (g.secs ?? 0), 0)).toBeLessThanOrEqual(TREE_MAX_SECS);
  });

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

describe("namedTests", () => {
  const files = tracked();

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

    it("defaults to 5 files and 35 seconds", () => {
      expect(NAMED_MAX_SECS).toBe(35);
      const heavy = Object.fromEntries(fake.map((f) => [f, 8]));
      expect(namedTests(["src/widget.ts"], fake, heavy)).toHaveLength(4); // 8 x 4 = 32; a fifth (40) does not fit
      const light = Object.fromEntries(fake.map((f) => [f, 0.1]));
      expect(namedTests(["src/widget.ts"], fake, light)).toHaveLength(5);
    });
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

  it("finds keep-digests among the example pins of the real tree", () => {
    const keep = scanningGuards(ROOT, ["examples"], tracked()).filter(
      (g: { file: string }) => g.file === "test/keep-digests.test.ts",
    );
    expect(keep).toHaveLength(1);
    expect(keep[0].pins).toBe(true);
  });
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
  const files = tracked();
  const plan = (changed: string[], related: string[], extra: Record<string, unknown> = {}) =>
    planTests({ ROOT, changed, files, related, ...extra }) as {
      own: string[];
      extras: Pick[];
      picked: string[];
      total: number;
    };

  it("caps own + guards + nearest at --max and puts the extras beyond it", () => {
    const related = Array.from({ length: 30 }, (_, i) => `test/near-${i}.test.ts`);
    const p = plan(["src/lint/rules/room-contents.ts"], related, { max: 7 });
    const capped = p.picked.filter((f) => f.startsWith("test/near-"));
    expect(capped).toEqual(related.slice(0, 7));
    expect(p.extras.length).toBeGreaterThan(0);
    expect(p.picked).toHaveLength(7 + p.extras.length);
  });

  it("selects the three scanners CI has failed on, by their rule", () => {
    const rule = (changed: string[], file: string) => plan(changed, []).extras.find((e) => e.file === file)?.rule;
    expect(rule(["test/cache.test.ts"], "test/no-cli-spawn.test.ts")).toBe("treeGuards");
    expect(rule(["src/cli/commands-analyze.ts"], "test/lint-provenance.test.ts")).toBe("treeGuards");
    expect(rule(["scripts/gen-module-map.ts"], "test/no-replace-chain-escapers.test.ts")).toBe("treeGuards");
    expect(rule(["src/lint/rules/room-contents.ts"], "test/lint-room-contents.test.ts")).toBe("namedTests");
  });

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
      tracked().filter((f) => /^test\/.*\.test\.ts$/.test(f)),
    );
    const by = (rule: string) => p.extras.filter((e) => e.rule === rule);
    expect(by("treeGuards").length).toBeLessThanOrEqual(TREE_MAX_FILES);
    expect(by("namedTests").length).toBeLessThanOrEqual(5);
  });

  it("runs no extra for an examples change, and only docs-flags for a page it reads", () => {
    expect(plan(["docs/agents/commands.md"], []).extras.map((e) => [e.rule, e.file])).toEqual([
      ["textGuards", DOCS_FLAGS],
    ]);
    expect(plan(["examples/studio.arch"], []).extras).toEqual([]);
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
      for (const f of TEXT_GUARDS) expect(tracked()).toContain(f);
    });

    it("lint-fix-texts: every error-catalogue file and the fix producers (the catalogue wakes the opaque guard too, RR.16 (5))", () => {
      const fixTexts = (changed: string[]) => whys(changed).filter(([f]) => f === FIX_TEXTS);
      for (const f of [
        "src/error-catalog.ts",
        "src/error-catalog-fixes.ts",
        "src/error-catalog-fixes-intent.ts",
        "src/error-catalog/layout.ts",
      ])
        expect(fixTexts([f]), f).toEqual([[FIX_TEXTS, `the error catalogue changed (${f})`]]);
      expect(guards(["src/fix-producers.ts"])).toEqual([FIX_TEXTS]);
      expect(whys(["src/fix-producers.ts"])).toEqual([[FIX_TEXTS, "the fix producers changed (src/fix-producers.ts)"]]);
    });

    it("a CHANGELOG-only or docs/backlog.md-only change pulls none of them", () => {
      expect(guards(["CHANGELOG.md"])).toEqual([]);
      expect(guards(["docs/backlog.md"])).toEqual([]);
    });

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
    });

    it("opaque-literal-guard: .gitleaksignore and every path it names, inside test/ or not", () => {
      expect(guards([".gitleaksignore"])).toEqual([OPAQUE_GUARD]);
      const excluded = [...(gitleaksExcluded(ROOT) as Set<string>)];
      const inTest = excluded.find((f) => f.startsWith("test/") && f.endsWith(".test.ts"));
      const outside = excluded.find((f) => !f.startsWith("test/"));
      expect(inTest).toBeDefined();
      expect(outside).toBeDefined();
      expect(guards([inTest!])).toEqual([OPAQUE_GUARD]);
      expect(guards([outside!])).toEqual([OPAQUE_GUARD]);
      expect(whys([outside!])).toEqual([[OPAQUE_GUARD, `a file .gitleaksignore names changed (${outside})`]]);
    });

    // RR.16: one case per follow-up from #867's reviews.
    it("RR.16 (1): docs-flags wakes on src/manifest.ts, the module it imports, read from its text", () => {
      expect(whys(["src/manifest.ts"])).toEqual([
        [DOCS_FLAGS, `a module ${DOCS_FLAGS} imports changed (src/manifest.ts)`],
      ]);
      expect([...(guardImports(ROOT, DOCS_FLAGS) as Set<string>)]).toContain("src/manifest.ts");
    });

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
    });

    it("RR.16 (3): an ordinary src/ change wakes none of them", () => {
      // Modules that compose no message, fix or hint text (a `message:`-building one wakes lint-fix-texts, (4)).
      const ordinary = ["src/axes.ts", "src/chrome-layout.ts", "src/compile-work.ts", "src/cursor.ts", "src/doc.ts"];
      for (const f of ordinary) {
        expect(files, f).toContain(f);
        expect(composesFixText(ROOT, f), f).toBeUndefined();
        expect(guards([f]), f).toEqual([]);
      }
      // Ceiling: of every src/**/*.ts, the share whose own change wakes lint-fix-texts by its trigger stays
      // under half (measured 120/286 when the import-closure and comment-line narrowings landed).
      const src = files.filter((f) => f.startsWith("src/") && f.endsWith(".ts"));
      const ctx = { excluded: new Set(), docs: new Set(), root: ROOT };
      const woken = src.filter((f) => textGuardTrigger(FIX_TEXTS, f, ctx) !== undefined);
      console.info(`lint-fix-texts wakes for ${woken.length}/${src.length} src/**/*.ts`);
      expect(woken.length / src.length).toBeLessThan(0.5);
    });

    it("RR.16 (4): lint-fix-texts wakes on a lone module whose own source composes fix text, read from it", () => {
      const fixTexts = (changed: string[]) => whys(changed).filter(([f]) => f === FIX_TEXTS);
      const composes: [string, string][] = [
        ["src/elements/door.ts", "a module with a `message:` property"],
        ["src/elements/furniture.ts", "a module with a `message:` property"],
        ["src/keep.ts", "a module with a `message:` property"],
        ["src/lock.ts", "a module with a `message:` property"],
        ["src/diagnostics.ts", "a module with a `message:` property"],
        ["src/lint/element-phrases.ts", "a module whose header names message text"],
      ];
      for (const [f, why] of composes) {
        expect(files, f).toContain(f);
        expect(fixTexts([f]), f).toEqual([[FIX_TEXTS, `${why} changed (${f})`]]);
      }
      // Element modules that draw or register but compose no text wake nothing.
      for (const f of ["src/elements/glyphs-bath.ts", "src/elements/index.ts", "src/elements/defs.ts"]) {
        expect(files, f).toContain(f);
        expect(composesFixText(ROOT, f), f).toBeUndefined();
        expect(guards([f]), f).not.toContain(FIX_TEXTS);
      }
      // Outside the guard's transitive import closure (src/while-fix.ts, src/cli/*), or `message:` only in
      // doc-comment prose (src/lint/ruleset.ts): no trigger.
      for (const f of ["src/while-fix.ts", "src/cli/link.ts", "src/lint/ruleset.ts"]) {
        expect(files, f).toContain(f);
        expect(composesFixText(ROOT, f), f).toBeUndefined();
        expect(guards([f]), f).not.toContain(FIX_TEXTS);
      }
      // Not code under src/, or gone from disk: nothing to read.
      expect(composesFixText(ROOT, "CHANGELOG.md")).toBeUndefined();
      expect(composesFixText(ROOT, "src/no-such-module.ts")).toBeUndefined();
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
    });

    it("RR.16 (6): a page deleted or renamed away still wakes docs-flags", () => {
      const page = "docs/says-no.md";
      const without = files.filter((f) => f !== page);
      const gone = (changed: string[]) =>
        (planTests({ ROOT, changed, files: without, related: [], gone: [page] }) as { extras: Pick[] }).extras
          .filter((e) => e.rule === "textGuards")
          .map((e) => [e.file, e.why]);
      expect(gone([])).toEqual([[DOCS_FLAGS, `a page ${DOCS_FLAGS} reads changed (${page})`]]);
      expect(gone(["docs/says-no-renamed.md"])).toEqual([[DOCS_FLAGS, `a page ${DOCS_FLAGS} reads changed (${page})`]]);
    });

    it("leaves them all out for a change that is no guard's input", () => {
      const none = ["test/cache.test.ts", "examples/README.md", "docs/backlog.md", "CHANGELOG.md", "package.json"];
      for (const f of none) expect(guards([f]), f).toEqual([]);
      expect(guards(none)).toEqual([]);
    });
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
  });
});

// The table counts each file's import and collect time, so a file costs more seconds than the test-time
// table gave it, and the next refresh moves every row by run-to-run noise (runners differ by up to 1.3x).
// The budgets were rescaled so the gate still picks what the test-time table's 15 / 10 / 5 s picked; these
// pin those picks (the budget-sensitive ones: a cheaper pick of the same rule rides along) on the real table
// and on one 1.3 times costlier.
describe("the picks survive a table 1.3 times costlier", () => {
  const files = tracked();
  const real = readDurations(ROOT) as Record<string, number>;
  const scaled = (k: number) =>
    Object.fromEntries(Object.entries(real).map(([f, s]) => [f, Math.round(s * k * 10) / 10])) as Record<
      string,
      number
    >;
  const T = (n: string) => (n.includes("/") ? n : `test/${n}.test.ts`);
  const scanners = (changed: string[], d: Record<string, number>) =>
    files_(treeGuards(ROOT, changed, files, TREE_MAX_FILES, TREE_MAX_SECS, d));
  // Each change set's source-tree scanners of 1 s or more that the test-time table's 15 s picked, and
  // `no-replace-chain-escapers` (0.2 s: cut at 25 s on a run's table before the sub-second rule).
  const SCANNERS: [string, string[], string[]][] = [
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
      "five trees",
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
        "docs-fences",
        "no-replace-chain-escapers",
      ],
    ],
  ];
  // A changed module and the costliest of its named tests the test-time table's 10 s picked.
  const NAMED: [string, string][] = [
    ["src/clause-order.ts", "clause-order-byte-identity"],
    ["src/lint/rules/footprint.ts", "footprint-any-placement"],
    ["src/elements/opening.ts", "window-opening-fix-charge"],
    ["src/geometry/joinery.ts", "joinery-pipeline"],
    ["src/lint/rules/room-contents.ts", "lint-room-contents"],
  ];
  // The costliest corpus pins the test-time table's 5 s picked for a change under src/.
  const PINS = [
    "keep-digests",
    "nav-grid-residual",
    "block-stair-frames",
    "plan-json-dropped",
    "packages/archlang-3d/test/browser-safety.test.ts",
  ];
  const related = nearestTests(ROOT, ["src/lint.ts"]) as string[];

  for (const k of [1, 1.3]) {
    it(`x${k}: every sub-second scanner, and the 1-s scanners each change set picked`, () => {
      const d = scaled(k);
      for (const [name, changed, want] of SCANNERS) {
        const got = scanners(changed, d);
        expect(got, name).toEqual(expect.arrayContaining(want.map(T)));
        // Free of the budget: no sub-second scanner is ever cut below the ceiling on files.
        const all = treeGuards(ROOT, changed, files, 1000, 0, d) as Pick[];
        if (all.length <= TREE_MAX_FILES) for (const g of all) expect(got, `${name}: ${g.file}`).toContain(g.file);
      }
    });

    it(`x${k}: the named tests and the corpus pins`, () => {
      const d = scaled(k);
      for (const [mod, test] of NAMED) expect(files_(namedTests([mod], files, d)), mod).toContain(T(test));
      const pins = files_(corpusPins(scanningGuards(ROOT, ["examples"], files, SCANNED_DIRS, d), related, PIN_SECS, d));
      expect(pins).toEqual(expect.arrayContaining(PINS.map(T)));
    });
  }
});
