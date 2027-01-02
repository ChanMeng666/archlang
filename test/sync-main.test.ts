/** scripts/sync-main.mjs: merge origin/main, script the record and generated-artifact conflicts, focus the re-review. */

import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { renderGeneratedArtifacts } from "../scripts/gen-generated-artifacts.js";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as syncMain from "../scripts/sync-main.mjs";
import { settleWorkerRpc } from "./helpers/event-loop.js";
import { selfReadArtifacts } from "./helpers/self-read-artifacts.js";
import { mkTmp } from "./helpers/tmp.js";

const {
  artifactSets,
  changedExports,
  classifyUnmerged,
  conflictLines,
  continueHint,
  diff3EditsBase,
  focusFiles,
  focusJson,
  importLinked,
  lowTierOnly,
  main,
  law3Refusal,
  nulPaths,
  parentsRefusal,
  parseArgs,
  reportLines,
  scriptableSets,
  sideDiff,
  treeDiff,
} = syncMain;

/**
 * The pure parts (classification, the re-review focus) on literal inputs; the partial-artifact list of
 * the real generator table and the guard that keeps it complete; then the whole script in process
 * against throwaway git repositories (`mkTmp`): a local `origin` whose `main` moved, a clone on a PR
 * branch, and a fake `.claude/hooks/generated-artifacts.json`. No network and no `gen:all` (`--no-gen`,
 * or a fake regenerator passed in).
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const JSON_TEXT = JSON.stringify({
  artifacts: { "gen/out.txt": "gen:x", "README.md": "gen:doors", ".claude/hooks/generated-artifacts.json": "gen:y" },
  partial: ["README.md"],
});

describe("pure parts", () => {
  const sets = artifactSets([JSON_TEXT]);

  it("reads the artifact keys and the partial list, as a union over both sides", () => {
    expect([...sets.artifacts].sort()).toEqual([".claude/hooks/generated-artifacts.json", "README.md", "gen/out.txt"]);
    expect([...sets.partial]).toEqual(["README.md"]);
    const both = artifactSets([JSON_TEXT, JSON.stringify({ artifacts: { "new.md": "gen:z" } }), null, "{not json"]);
    expect(both.artifacts.has("new.md")).toBe(true);
    expect(both.artifacts.has("gen/out.txt")).toBe(true);
  });

  it("scripts an artifact only when both sides call it a whole-file artifact", () => {
    const theirs = JSON.stringify({ artifacts: { "gen/out.txt": "gen:x", "gen/new.txt": "gen:z" }, partial: [] });
    const s = scriptableSets(JSON_TEXT, theirs);
    expect(classifyUnmerged("gen/out.txt", s)).toBe("generated");
    // An artifact only main knows of is the branch's hand-written file of that name.
    expect(classifyUnmerged("gen/new.txt", s)).toBe("conflict");
    // Partial on either side is partial.
    expect(
      classifyUnmerged("README.md", scriptableSets(JSON_TEXT, JSON_TEXT.replace(',"partial":["README.md"]', ""))),
    ).toBe("conflict");
  });

  it("classifies each unmerged path", () => {
    expect(classifyUnmerged("gen/out.txt", sets)).toBe("generated");
    expect(classifyUnmerged("CHANGELOG.md", sets)).toBe("changelog");
    expect(classifyUnmerged("src/a.ts", sets)).toBe("conflict");
    // A region-only artifact keeps the branch's hand edits outside the region: never one side.
    expect(classifyUnmerged("README.md", sets)).toBe("conflict");
    // CHANGELOG.md deleted on one side (no stage 2 or 3) is not a union merge.
    expect(classifyUnmerged("CHANGELOG.md", sets, [1, 3])).toBe("conflict");
    expect(classifyUnmerged("CHANGELOG.md", sets, [2, 3])).toBe("changelog");
    // Each package's own changelog follows the root one's rule; a namesake elsewhere does not.
    for (const f of ["packages/archlang-3d/CHANGELOG.md", "editors/vscode/CHANGELOG.md"]) {
      expect(classifyUnmerged(f, sets), f).toBe("changelog");
      expect(classifyUnmerged(f, sets, [1, 2]), f).toBe("conflict");
    }
    for (const f of [
      "docs/CHANGELOG.md",
      "packages/a/b/CHANGELOG.md",
      "packages/CHANGELOG.md",
      "x/packages/a/CHANGELOG.md",
    ])
      expect(classifyUnmerged(f, sets), f).toBe("conflict");
  });

  it("a diff3 hunk with base lines is two edits of one entry; an empty base is two insertions", () => {
    const hunk = (base: string[]) =>
      [
        "head",
        "<<<<<<< ours",
        "- ours",
        ...(base.length ? ["||||||| base", ...base] : ["||||||| base"]),
        "=======",
        "- theirs",
        ">>>>>>> theirs",
        "tail",
      ].join("\n");
    expect(diff3EditsBase(hunk([]))).toBe(false);
    expect(diff3EditsBase(hunk(["- the entry both sides reworded"]))).toBe(true);
    expect(diff3EditsBase("no conflict at all\n")).toBe(false);
  });

  it("overlap: files both sides changed, minus records, whole-file artifacts and low-tier paths", () => {
    const shared = ["CHANGELOG.md", "gen/out.txt", "README.md", "docs/plans/x.md", ".claude/rules/y.md", "src/c.ts"];
    const f = focusFiles({
      prFiles: ["src/a.ts", ...shared],
      mainFiles: ["src/z.ts", ...shared],
      hand: ["src/h.ts", "docs/plans/x.md", "src/c.ts"],
      sets,
    });
    // README.md is a region-only artifact: its hand-written part is reviewed, so it stays.
    expect(f).toEqual({ overlap: ["README.md", "src/c.ts"], hand: ["src/c.ts", "src/h.ts"] });
    expect(focusFiles({ prFiles: ["src/a.ts"], mainFiles: ["src/b.ts"], sets })).toEqual({ overlap: [], hand: [] });
  });

  it("import-linked: code main changed that a PR file imports or is imported by, one level", () => {
    const graph: Record<string, string[]> = {
      "src/pr.ts": ["src/dep.ts"],
      "src/user.ts": ["src/pr.ts"],
      "src/far.ts": ["src/user.ts"],
      "src/both.ts": ["src/dep.ts"],
    };
    const importsOf = (f: string) => graph[f] ?? [];
    expect(
      importLinked({
        prFiles: ["src/pr.ts", "src/both.ts", "docs/plans/p.md"],
        mainFiles: ["src/dep.ts", "src/user.ts", "src/far.ts", "src/both.ts", "docs/x.md", "gen/out.txt"],
        importsOf,
        sets,
      }),
    ).toEqual([
      {
        file: "src/dep.ts",
        via: [
          { file: "src/both.ts", how: "imported by" },
          { file: "src/pr.ts", how: "imported by" },
        ],
      },
      { file: "src/user.ts", via: [{ file: "src/pr.ts", how: "imports" }] },
    ]);
  });

  it("JSON marks the deleted side of an import and keeps ordinary links as bare paths", () => {
    const graph: Record<string, string[]> = {
      "src/pr.ts": ["src/gone.ts", "src/live.ts"],
      "src/user.ts": ["src/old.ts", "src/pr.ts"],
    };
    const links = importLinked({
      mainFiles: ["src/gone.ts", "src/live.ts", "src/user.ts"],
      prFiles: ["src/old.ts", "src/pr.ts"],
      importsOf: (f: string) => graph[f] ?? [],
      gone: new Set(["src/gone.ts", "src/old.ts"]),
    });
    expect(focusJson({ importLinked: links }).importLinked).toEqual([
      "src/gone.ts [deleted]",
      "src/live.ts",
      "src/user.ts (imports src/old.ts [deleted])",
    ]);
  });

  it("changed exports: export lines main's side added or removed, per file, artifacts skipped", () => {
    const diff = [
      "diff --git a/src/b.ts b/src/b.ts",
      "--- a/src/b.ts",
      "+++ b/src/b.ts",
      "@@ -1 +1,2 @@",
      "-export function old(x: number) {",
      "+export async function fresh(x: number) {",
      "+export const old = fresh;",
      "+  const inner = 1;",
      "diff --git a/src/context-size.ts b/src/context-size.ts",
      "@@ -1 +1 @@",
      "-export const CONTEXT_BYTES = 1;",
      "+export const CONTEXT_BYTES = 2;",
      "diff --git a/scripts/x.mjs b/scripts/x.mjs",
      "@@ -0,0 +1 @@",
      "+export class Thing {}",
      "",
    ].join("\n");
    expect(changedExports(diff, (f: string) => f === "src/context-size.ts")).toEqual({
      declarations: ["scripts/x.mjs: Thing", "src/b.ts: fresh", "src/b.ts: old"],
      bodies: [],
    });
  });

  it("changed exports: a body-only change is read from the hunk header (the c2978a47 shape)", () => {
    // c2978a47 changed `doorSwing`'s body and not its `export` line; `git diff -U0` names the function
    // only in the hunk header's context.
    const diff = [
      "diff --git a/src/geometry.ts b/src/geometry.ts",
      "--- a/src/geometry.ts",
      "+++ b/src/geometry.ts",
      "@@ -537 +537,3 @@ export function doorSwing(d: RDoor): Swing | null {",
      "-  const r = d.width;",
      "+  const r = leafWidth(d);",
      "@@ -566,0 +571 @@ function doorRec(d: RDoor): Rec<Point> {",
      "+  rec.push(x);",
      "@@ -126 +126 @@ export const ELEMENT_GRAMMAR: Record<string, string> = {",
      '-  door: "a",',
      '+  door: "b",',
      "",
    ].join("\n");
    expect(changedExports(diff)).toEqual({
      declarations: [],
      bodies: ["src/geometry.ts: ELEMENT_GRAMMAR", "src/geometry.ts: doorSwing"],
    });
  });

  it("the report is a focus block for the red team, never a verdict", () => {
    const lines = reportLines({
      head: "f".repeat(40),
      scripted: ["CHANGELOG.md"],
      regenerated: [],
      focus: {
        overlap: [],
        hand: ["src/h.ts"],
        importLinked: [{ file: "src/dep.ts", via: [{ file: "src/pr.ts", how: "imported by" }] }],
        changedExports: ["src/dep.ts: f"],
        changedExportBodies: ["src/dep.ts: g"],
      },
    });
    expect(lines).toEqual([
      "scripted: CHANGELOG.md",
      `re-review focus (red-team the merged head ${"f".repeat(40)}; start here):`,
      "  overlap (both the PR and main changed): none",
      "  hand-resolved conflicts:",
      "    src/h.ts",
      "  import-linked (main changed; one import from a PR file):",
      "    src/dep.ts (imported by src/pr.ts)",
      "  export declarations main added/removed (grep their callers in the PR):",
      "    src/dep.ts: f",
      "  exports whose body main changed (grep their callers in the PR):",
      "    src/dep.ts: g",
      `head: ${"f".repeat(40)}`,
    ]);
    expect(lines.join("\n")).not.toMatch(/carries/);
  });

  it("stop hints echo the flags the sync was started with; a partial artifact gets its own advice", () => {
    const hint = continueHint(parseArgs(["--push", "--no-gen", "--changelog-exempt"]));
    expect(hint).toBe("npm run sync:main -- --continue --push --no-gen --changelog-exempt");
    const lines = conflictLines(["README.md", "src/a.ts"], new Set(["README.md"]), hint).join("\n");
    expect(lines).toContain("README.md (only its marked region is generated; the rest is hand-written.");
    expect(lines).toContain("git checkout --ours -- <file>");
    expect(lines).toContain(`then \`${hint}\``);
  });

  it("law 3's test: only low-tier paths pass (classify()'s rules); anything not a path list fails", () => {
    expect(lowTierOnly([])).toEqual({ ok: true, offending: [] });
    expect(lowTierOnly(["docs/plans/x/cards.md", ".claude/rules/y.md"])).toEqual({ ok: true, offending: [] });
    expect(lowTierOnly(["docs/plans/x.md", "src/a.ts", "CHANGELOG.md", "weird/file"])).toEqual({
      ok: false,
      offending: ["src/a.ts", "CHANGELOG.md", "weird/file"],
    });
    expect(lowTierOnly(["docs/agents/commands.md"]).ok).toBe(false);
    for (const bad of [null, "docs/plans/x.md", ["docs/plans/x.md", ""], [1]]) expect(lowTierOnly(bad).ok).toBe(false);
    expect(nulPaths("")).toEqual([]);
    expect(nulPaths("a\0b c\0")).toEqual(["a", "b c"]);
    expect(() => nulPaths("a\0b")).toThrow(/cut short/);
  });

  it("parses the flags and refuses an unknown one", () => {
    expect(parseArgs(["--continue", "--no-gen", "--json"])).toEqual({
      resume: true,
      push: false,
      gen: false,
      json: true,
      exempt: false,
    });
    expect(() => parseArgs(["--force"])).toThrow(/unknown argument --force/);
  });
});

describe("partial artifacts in the real generator table", () => {
  const partial = (JSON.parse(renderGeneratedArtifacts()) as { partial: string[] }).partial;

  it("are the files a generator rewrites only in part (pinned)", () => {
    expect(partial).toEqual([
      "plugins/archlang/.claude-plugin/plugin.json",
      "docs-site/public/_headers",
      "packages/mcp/README.md",
      "editors/vscode/README.md",
      "llms.txt",
      // Not README.md (written whole from scripts/templates/README.md since card RM9.241), not
      // docs-site/extend.md (written whole from scripts/templates/extend.md since card RM9.231) and
      // not docs-site/public/community.json (written whole from site-shared/community.json).
    ]);
  });

  it("places gen:doors' loop reads, its own and scripts/community-list.ts's: block surfaces, not the files it writes whole", () => {
    const selfRead = selfReadArtifacts(ROOT);
    for (const f of ["packages/mcp/README.md", "editors/vscode/README.md", "llms.txt"])
      expect(selfRead, f).toContain(f);
    for (const f of ["README.md", "docs-site/extend.md", "docs-site/public/community.json"])
      expect(selfRead, f).not.toContain(f);
  });

  it("scans the modules a generator imports, and flags a read of its artifact there", () => {
    const root = mkTmp("archlang-self-read-");
    try {
      const plant = (files: Files) => {
        for (const [p, text] of Object.entries(files)) {
          mkdirSync(dirname(join(root, p)), { recursive: true });
          writeFileSync(join(root, p), text);
        }
      };
      plant({
        "package.json": JSON.stringify({
          scripts: {
            "gen:a": "tsx scripts/gen-a.ts",
            "gen:b": "tsx scripts/gen-b.ts",
            "gen:c": "tsx scripts/gen-c.ts",
          },
        }),
        // gen:a writes its page through a helper module that reads the page back first.
        "scripts/gen-a.ts": 'import { writeA } from "./a-helper.js";\nwriteA();\n',
        "scripts/a-helper.ts":
          'import { readFileSync, writeFileSync } from "node:fs";\nimport { more } from "./a-deeper.js";\nexport function writeA(): void {\n  writeFileSync("out/a.md", readFileSync("out/a.md", "utf8") + more());\n}\n',
        "scripts/a-deeper.ts": 'export const more = (): string => "";\n',
        // gen:b's helper, two imports down, walks an inline-typed table whose one row names `out/b.md`
        // by an exported constant, and writes `out/b2.md` through a differently spelled path: it is
        // flagged for `out/b.md` only by placing that row (the write-back fallback cannot fire).
        "scripts/gen-b.ts": 'import "./b-mid.js";\n',
        "scripts/b-mid.ts": 'import { writeB } from "./b-helper.js";\nwriteB();\n',
        "scripts/b-helper.ts": [
          'import { readFileSync, writeFileSync } from "node:fs";',
          'import { join, resolve } from "node:path";',
          'const ROOT = ".";',
          'export const B_PAGE = "out/b.md";',
          "const PAGES: readonly { file: string }[] = [",
          "  { file: B_PAGE },",
          "];",
          "export function writeB(): void {",
          "  for (const s of PAGES) {",
          '    const text = readFileSync(resolve(ROOT, s.file), "utf8");',
          '    writeFileSync(join(ROOT, "out", "b2.md"), text);',
          "  }",
          "}",
          "",
        ].join("\n"),
        // gen:c imports nothing; a module it never imports reads its artifact.
        "scripts/gen-c.ts": 'import { writeFileSync } from "node:fs";\nwriteFileSync("out/c.md", "c");\n',
        "scripts/not-imported.ts": 'import { readFileSync } from "node:fs";\nreadFileSync("out/c.md", "utf8");\n',
      });
      const table = [
        { script: "gen:a", artifacts: ["out/a.md"] },
        { script: "gen:b", artifacts: ["out/b.md", "out/b2.md"] },
        { script: "gen:c", artifacts: ["out/c.md"] },
      ];
      expect(selfReadArtifacts(root, table)).toEqual(["out/a.md", "out/b.md"]);
      // A row the scan cannot place, read through a path the module also writes: the read counts
      // against every file the generator writes.
      plant({
        "scripts/b-helper.ts": readFileSync(join(root, "scripts/b-helper.ts"), "utf8")
          .replace("{ file: B_PAGE }", '{ file: OUT + "/b.md" }')
          .replace(
            '    const text = readFileSync(resolve(ROOT, s.file), "utf8");\n    writeFileSync(join(ROOT, "out", "b2.md"), text);',
            '    const path = resolve(ROOT, s.file);\n    writeFileSync(path, readFileSync(path, "utf8"));',
          ),
      });
      expect(selfReadArtifacts(root, [{ script: "gen:b", artifacts: ["out/b.md", "out/b2.md"] }])).toEqual([
        "out/b.md",
        "out/b2.md",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it("would flag a read of the README gen:doors writes whole, through README_SURFACE (card RM9.241)", () => {
    const root = mkTmp("archlang-self-read-readme-");
    try {
      const source = readFileSync(join(ROOT, "scripts/gen-doors.ts"), "utf8");
      const table = [{ script: "gen:doors", artifacts: ["README.md", "llms.txt"] }];
      const plant = (text: string) => {
        mkdirSync(join(root, "scripts"), { recursive: true });
        writeFileSync(
          join(root, "package.json"),
          JSON.stringify({
            scripts: { "gen:doors": "tsx scripts/gen-doors.ts", "gen:other": "tsx scripts/gen-other.ts" },
          }),
        );
        writeFileSync(join(root, "scripts/gen-doors.ts"), text);
      };
      // The module as it is reads its block surfaces back, never the README.
      plant(source);
      expect(selfReadArtifacts(root, table)).toEqual(["llms.txt"]);
      // A read of the README through its surface row is placed and flagged.
      plant(
        `${source}\nexport const readBack = (): string => readFileSync(resolve(ROOT, README_SURFACE.file), "utf8");\n`,
      );
      expect(selfReadArtifacts(root, table)).toEqual(["README.md", "llms.txt"]);
      // A surface that no generator's row lists is not placed: read through a path the module also
      // writes, it counts against every artifact.
      plant(
        [
          'import { readFileSync, writeFileSync } from "node:fs";',
          'import { resolve } from "node:path";',
          'const ROOT = ".";',
          'const ELSEWHERE = { file: "elsewhere.md" };',
          'writeFileSync(resolve(ROOT, ELSEWHERE.file), readFileSync(resolve(ROOT, ELSEWHERE.file), "utf8"));',
          "",
        ].join("\n"),
      );
      expect(selfReadArtifacts(root, table)).toEqual(["README.md", "llms.txt"]);
      // The same file in another generator's row is placed there, not here.
      const other = { script: "gen:other", artifacts: ["elsewhere.md"] };
      writeFileSync(join(root, "scripts/gen-other.ts"), "export {};\n");
      expect(selfReadArtifacts(root, [...table, other])).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  /** Read by their own generator only to compare with the new rendering; written whole. */
  const READ_TO_COMPARE: Record<string, string> = {
    "src/context-size.ts": "gen:llms reads it to decide whether the measured size moved, then writes it whole",
    "packages/mcp/src/playground-libs.json":
      "compare inflated modules with source, then keep or regenerate the entire archive",
  };

  it("a generator that reads its own artifact marks it partial, and nothing else is marked", () => {
    const selfRead = selfReadArtifacts(ROOT);
    const unmarked = selfRead.filter((a) => !partial.includes(a) && READ_TO_COMPARE[a] === undefined);
    expect(unmarked, "mark these `partial` in scripts/generators.ts, or list them in READ_TO_COMPARE").toEqual([]);
    expect(
      partial.filter((a) => !selfRead.includes(a)),
      "marked partial but no generator reads them",
    ).toEqual([]);
    expect(
      Object.keys(READ_TO_COMPARE).filter((a) => !selfRead.includes(a)),
      "stale READ_TO_COMPARE",
    ).toEqual([]);
  });
});

// ---- the whole script on throwaway repositories -----------------------------------------------

const CHANGELOG_BASE = [
  "# Changelog",
  "",
  "## [Unreleased]",
  "",
  "### Added",
  "",
  "- base entry",
  "",
  "## [1.0.0] - 2026-01-01",
  "",
  "- old entry",
  "",
].join("\n");

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

type Files = Record<string, string>;

/** `origin` (on `main`) with `base`, and a clone `work` on branch `feat`. */
function setup(base: Files) {
  const root = mkTmp("archlang-sync-main-");
  roots.push(root);
  const origin = join(root, "origin");
  const work = join(root, "work");
  let starts = 0;
  const git = (cwd: string, ...args: string[]) => {
    starts++;
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  };
  // Each repository is private to this test. Append local overrides in one write
  // instead of starting seven git config processes per repository on Windows.
  const configure = (cwd: string) =>
    appendFileSync(
      join(cwd, ".git", "config"),
      `
[core]
    autocrlf = false
    hooksPath = ${JSON.stringify(join(root, "no-hooks"))}
[user]
    name = sync-main
    email = sync-main@example.invalid
[commit]
    gpgsign = false
[gc]
    auto = 0
[maintenance]
    auto = false
`,
    );
  const write = (cwd: string, files: Files) => {
    for (const [p, text] of Object.entries(files)) {
      mkdirSync(dirname(join(cwd, p)), { recursive: true });
      writeFileSync(join(cwd, p), text);
    }
  };
  const commit = (cwd: string, files: Files, msg: string) => {
    write(cwd, files);
    git(cwd, "add", "-A");
    git(cwd, "commit", "-q", "-m", msg);
  };
  mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  configure(origin);
  commit(origin, base, "base");
  // The checkout is written with the clone's own config: a global `core.autocrlf=true` would otherwise
  // check out CRLF copies that the next `git add -A` commits as changes to every file.
  git(root, "clone", "-q", "-c", "core.autocrlf=false", origin, work);
  configure(work);
  git(work, "checkout", "-q", "-b", "feat");
  const lines: { out: string[]; err: string[] } = { out: [], err: [] };
  const run = (argv: string[], runGen?: (root: string) => boolean) => {
    lines.out = [];
    lines.err = [];
    const code = main(argv, {
      cwd: work,
      out: (l: string) => lines.out.push(l),
      err: (l: string) => lines.err.push(l),
      runGen,
    });
    return { code, out: lines.out, err: lines.err, json: () => JSON.parse(lines.out.join("\n")) };
  };
  const remoteHead = (branch: string) => git(origin, "rev-parse", "-q", "--verify", `refs/heads/${branch}`);
  return { root, origin, work, git, write, commit, run, remoteHead, setupStarts: starts };
}

const BASE: Files = {
  ".claude/hooks/generated-artifacts.json": JSON_TEXT,
  "CHANGELOG.md": CHANGELOG_BASE,
  "gen/out.txt": "count 1\n",
  "README.md": "# Readme\n\nhand text\n",
  "src/a.txt": "a\n",
  "src/b.txt": "b\n",
  "src/pr.ts": 'import { old } from "./dep.js";\nexport const pr = old;\n',
  "src/dep.ts": "export function old() {\n  return 1;\n}\n",
  "src/shared.txt": "one\ntwo\nthree\nfour\nfive\n",
  "docs/plans/notes.md": "one\ntwo\nthree\nfour\nfive\n",
};

const withEntry = (entry: string, text = CHANGELOG_BASE) => text.replace("- base entry\n", `- base entry\n${entry}\n`);
const ends = (one: string, five: string) => `${one}\ntwo\nthree\nfour\n${five}\n`;

// These integration cases start real Git processes. Keep the existing Windows timeout.
describe("sync:main on a throwaway repository", { timeout: 30_000 }, () => {
  it("scripts a CHANGELOG and a generated-file conflict, commits, lists the focus, then pushes", () => {
    const r = setup(BASE);
    expect(r.setupStarts).toBeLessThanOrEqual(5); // init, add, commit, clone, checkout
    r.commit(
      r.work,
      {
        "CHANGELOG.md": withEntry("- branch entry"),
        "gen/out.txt": "count 2\n",
        "src/a.txt": "A\n",
        "src/pr.ts": 'import { old } from "./dep.js";\nexport const pr = old;\nexport const pr2 = pr;\n',
        "src/shared.txt": ends("ONE", "five"),
        "docs/plans/notes.md": ends("ONE", "five"),
      },
      "pr",
    );
    r.commit(
      r.origin,
      {
        "CHANGELOG.md": withEntry("- main entry"),
        "gen/out.txt": "count 3\n",
        "src/b.txt": "B\n",
        "src/dep.ts": "export function fresh() {\n  return 2;\n}\nexport const old = fresh;\n",
        "src/shared.txt": ends("one", "FIVE"),
        "docs/plans/notes.md": ends("one", "FIVE"),
      },
      "main",
    );
    const oldHead = r.git(r.work, "rev-parse", "HEAD");
    const res = r.run(["--no-gen", "--json", "--push"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    const j = res.json();
    // The low-tier docs/plans file merged cleanly from both sides and is no focus; src/shared.txt is.
    expect(j).toMatchObject({
      upToDate: false,
      oldHead,
      hand: [],
      pushed: true,
      focus: {
        overlap: ["src/shared.txt"],
        hand: [],
        importLinked: ["src/dep.ts"],
        changedExports: ["src/dep.ts: fresh", "src/dep.ts: old"],
      },
    });
    expect(j).not.toHaveProperty("reviewCarries");
    expect([...j.scripted].sort()).toEqual(["CHANGELOG.md", "gen/out.txt"]);
    expect(j.head).toMatch(/^[0-9a-f]{40}$/);
    expect(r.git(r.work, "rev-parse", "HEAD")).toBe(j.head);
    expect(r.remoteHead("feat")).toBe(j.head);
    expect(r.git(r.work, "log", "-1", "--format=%P").split(" ")).toHaveLength(2);
    expect(r.git(r.work, "status", "--porcelain", "--untracked-files=no")).toBe("");
    const changelog = readFileSync(join(r.work, "CHANGELOG.md"), "utf8");
    expect(changelog).toContain("- branch entry\n");
    expect(changelog).toContain("- main entry\n");
    expect(readFileSync(join(r.work, "gen/out.txt"), "utf8")).toBe("count 3\n");
    expect(r.git(r.work, "log", "-1", "--format=%s")).toBe("Merge remote-tracking branch 'origin/main' into feat");
    // Nothing to merge on a second run: no focus without a merge, and no push of what the remote has.
    const again = r.run(["--no-gen", "--json", "--push"]);
    expect(again.code).toBe(0);
    expect(again.json()).toEqual({
      upToDate: true,
      head: j.head,
      oldHead: j.head,
      scripted: [],
      hand: [],
      pushed: false,
      focus: null,
      law3: null,
    });
    expect(again.err.join("\n")).toContain("not pushed (already up to date)");
  });

  it("text mode ends with the focus block and the new head's full SHA; a failed push still prints it", () => {
    const r = setup(BASE);
    r.commit(r.work, { "src/a.txt": "A\n" }, "pr");
    r.commit(r.origin, { "src/b.txt": "B\n" }, "main");
    r.git(r.work, "remote", "set-url", "--push", "origin", join(r.root, "no-such-remote"));
    const res = r.run(["--no-gen", "--push"]);
    expect(res.code).toBe(1);
    const head = r.git(r.work, "rev-parse", "HEAD");
    expect(res.out.slice(1)).toEqual([
      `re-review focus (red-team the merged head ${head}; start here):`,
      "  overlap (both the PR and main changed): none",
      "  hand-resolved conflicts: none",
      "  import-linked (main changed; one import from a PR file): none",
      "  export declarations main added/removed (grep their callers in the PR): none",
      "  exports whose body main changed (grep their callers in the PR): none",
      `head: ${head}`,
      "law 3: new review needed (main brought src/b.txt)",
    ]);
    expect(res.err.join("\n")).toContain("git push failed");
    expect(res.err.join("\n")).toContain(`the merge is committed (${head}) but not pushed`);
  });

  it("a rename counts both paths (--no-renames): main's edit of the old path overlaps the PR", () => {
    const r = setup(BASE);
    r.git(r.work, "mv", "src/shared.txt", "src/moved.txt");
    r.git(r.work, "commit", "-q", "-m", "pr: rename");
    r.commit(r.origin, { "src/shared.txt": ends("one", "FIVE") }, "main");
    const res = r.run(["--no-gen", "--json"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    expect(res.json().focus.overlap).toEqual(["src/shared.txt"]);
  });

  /** The import-linked lines a sync prints. */
  const linkedLines = (r: ReturnType<typeof setup>) => {
    const res = r.run(["--no-gen"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    const at = res.out.findIndex((l) => l.startsWith("  import-linked"));
    return res.out.slice(
      at + 1,
      res.out.findIndex((l) => l.startsWith("  export declarations")),
    );
  };
  const importsDep = { "src/pr.ts": 'import { old } from "./dep.js";\nexport const pr = old();\n' };

  it("import-linked lists a module main renamed that a PR file imports", async () => {
    await settleWorkerRpc();
    const r = setup(BASE);
    r.commit(r.work, importsDep, "pr");
    r.git(r.origin, "mv", "src/dep.ts", "src/dep2.ts");
    r.git(r.origin, "commit", "-q", "-m", "main: rename");
    expect(linkedLines(r)).toEqual(["    src/dep.ts [deleted] (imported by src/pr.ts)"]);
  });

  it("import-linked lists a module the PR deleted that a file main changed imports", async () => {
    await settleWorkerRpc();
    const r = setup(BASE);
    r.git(r.work, "rm", "-q", "src/dep.ts", "src/pr.ts");
    r.git(r.work, "commit", "-q", "-m", "pr: delete");
    r.commit(r.origin, { "src/user.ts": 'import { old } from "./dep.js";\nexport const u = old;\n' }, "main");
    expect(linkedLines(r)).toEqual(["    src/user.ts (imports src/dep.ts [deleted])"]);
  });

  it("import-linked names the replacement that answers an import, not the deleted module", async () => {
    await settleWorkerRpc();
    const r = setup(BASE);
    r.commit(r.work, importsDep, "pr");
    r.git(r.origin, "rm", "-q", "src/dep.ts");
    r.commit(r.origin, { "src/dep.mjs": "export const old = () => 2;\n" }, "main: replace");
    expect(linkedLines(r)).toEqual(["    src/dep.mjs (imported by src/pr.ts)"]);
  });

  it("stops on real conflicts, then --continue keeps --push, stages only artifacts, records the hand files", () => {
    const r = setup(BASE);
    r.commit(
      r.work,
      { "src/a.txt": "branch\n", "README.md": "# Readme\n\nbranch text\n", "gen/out.txt": "count 2\n" },
      "pr",
    );
    r.commit(
      r.origin,
      { "src/a.txt": "main\n", "README.md": "# Readme\n\nmain text\n", "gen/out.txt": "count 3\n" },
      "main",
    );
    const oldHead = r.git(r.work, "rev-parse", "HEAD");
    const stop = r.run(["--no-gen", "--push"]);
    expect(stop.code).toBe(2);
    const said = stop.err.join("\n");
    expect(said).toContain("  README.md (only its marked region is generated");
    expect(said).toContain("  src/a.txt");
    expect(said).toContain("then `npm run sync:main -- --continue --push --no-gen`");
    expect(r.git(r.work, "rev-parse", "-q", "--verify", "MERGE_HEAD")).toMatch(/^[0-9a-f]{40}$/);
    expect(r.git(r.work, "diff", "--name-only", "--diff-filter=U").split("\n")).toEqual(["README.md", "src/a.txt"]);
    // The generated file was already taken from main and staged.
    expect(readFileSync(join(r.work, "gen/out.txt"), "utf8")).toBe("count 3\n");

    // Staged with its markers still in it: refused.
    r.git(r.work, "add", "README.md", "src/a.txt");
    expect(r.run(["--continue", "--no-gen"]).code).toBe(2);

    r.write(r.work, { "src/a.txt": "both\n", "README.md": "# Readme\n\nboth texts\n", "notes.txt": "untracked\n" });
    r.git(r.work, "add", "README.md", "src/a.txt");
    let regenerated = 0;
    const fakeGen = (root: string) => {
      regenerated++;
      writeFileSync(join(root, "gen/out.txt"), "regenerated\n");
      writeFileSync(join(root, "stray.txt"), "a file no generator owns\n");
      return true;
    };
    // --push is not repeated: the sync was started with it.
    const res = r.run(["--continue", "--json"], fakeGen);
    expect(res.code, res.err.join("\n")).toBe(0);
    expect(regenerated).toBe(1);
    const j = res.json();
    expect(j).toMatchObject({
      upToDate: false,
      oldHead,
      scripted: ["gen/out.txt"],
      hand: ["README.md", "src/a.txt"],
      pushed: true,
      focus: {
        overlap: ["README.md", "src/a.txt"],
        hand: ["README.md", "src/a.txt"],
        importLinked: [],
        changedExports: [],
        changedExportBodies: [],
      },
    });
    expect(r.remoteHead("feat")).toBe(j.head);
    expect(r.git(r.work, "show", "HEAD:gen/out.txt")).toBe("regenerated");
    // Never `git add -A`: the regenerator's stray file is reported and left out of the commit, and an
    // untracked file from before the regeneration is not even reported.
    expect(r.git(r.work, "ls-tree", "--name-only", "HEAD")).not.toContain("stray.txt");
    expect(existsSync(join(r.work, "stray.txt"))).toBe(true);
    const strayLine = res.err.find((l) => l.includes("not generated artifacts")) ?? "";
    expect(strayLine).toContain("stray.txt");
    expect(strayLine).not.toContain("notes.txt");
  });

  it("a CHANGELOG entry both sides edited is a hand conflict; an artifact only main knows of is too", () => {
    const r = setup(BASE);
    r.commit(
      r.work,
      {
        "CHANGELOG.md": CHANGELOG_BASE.replace("- base entry", "- base entry, reworded by the PR"),
        "gen/new.txt": "mine\n",
      },
      "pr",
    );
    const json = JSON.stringify({
      ...JSON.parse(JSON_TEXT),
      artifacts: { ...JSON.parse(JSON_TEXT).artifacts, "gen/new.txt": "gen:z" },
    });
    r.commit(
      r.origin,
      {
        "CHANGELOG.md": CHANGELOG_BASE.replace("- base entry", "- base entry, reworded on main"),
        "gen/new.txt": "generated\n",
        ".claude/hooks/generated-artifacts.json": json,
      },
      "main",
    );
    const res = r.run(["--no-gen"]);
    expect(res.code).toBe(2);
    const said = res.err.join("\n");
    expect(said).toContain("  CHANGELOG.md");
    expect(said).toContain("  gen/new.txt");
    expect(said).not.toContain("resolved CHANGELOG.md");
  });

  it.each([true, false])("leaves a continuation beside a competing bullet for hand merge (main: %s)", (onMain) => {
    const r = setup(BASE);
    const continuation = withEntry("  still part of the base entry");
    const bullet = withEntry("- new entry");
    r.commit(r.work, { "CHANGELOG.md": onMain ? bullet : continuation }, "pr");
    r.commit(r.origin, { "CHANGELOG.md": onMain ? continuation : bullet }, "main");
    const head = r.git(r.work, "rev-parse", "HEAD");
    const stopped = r.run(["--no-gen"]);
    expect(stopped.code).toBe(2);
    expect(stopped.err.join("\n")).toContain("  CHANGELOG.md");
    expect(r.git(r.work, "rev-parse", "HEAD")).toBe(head);
    expect(r.git(r.work, "diff", "--name-only", "--diff-filter=U")).toBe("CHANGELOG.md");
  });

  it("combines two new Fixed sections under one heading after a release", () => {
    const empty = CHANGELOG_BASE.replace("### Added\n\n- base entry\n\n", "");
    const r = setup({ ...BASE, "CHANGELOG.md": empty });
    const fixed = (text: string) => empty.replace("## [Unreleased]", `## [Unreleased]\n\n### Fixed\n\n${text}`);
    r.commit(r.work, { "CHANGELOG.md": fixed("- branch") }, "pr");
    r.commit(r.origin, { "CHANGELOG.md": fixed("- main") }, "main");
    const result = r.run(["--no-gen"]);
    expect(result.code, result.err.join("\n")).toBe(0);
    expect(readFileSync(join(r.work, "CHANGELOG.md"), "utf8")).toBe(fixed("- branch\n- main"));
  });

  it("unites complete entries only, under their own headings", () => {
    const r = setup(BASE);
    const shared = "- shared\n  whole entry";
    const pr = `- branch\n${shared}\n- similar\n  first ending`;
    const main = `${shared}\n- similar\n  second ending\n\n### Fixed\n\n${shared}`;
    r.commit(r.work, { "CHANGELOG.md": withEntry(pr) }, "pr");
    r.commit(r.origin, { "CHANGELOG.md": withEntry(main) }, "main");
    const result = r.run(["--no-gen"]);
    expect(result.code, result.err.join("\n")).toBe(0);
    expect(readFileSync(join(r.work, "CHANGELOG.md"), "utf8")).toBe(
      withEntry(`${pr}\n- similar\n  second ending\n\n### Fixed\n\n${shared}`),
    );
  });

  it("keeps a shared last line with each new entry, including in a package changelog", () => {
    const f = "packages/archlang-3d/CHANGELOG.md";
    const r = setup({ ...BASE, [f]: CHANGELOG_BASE });
    const pr = "- branch entry\n  same tail";
    const main = "- main entry\n  same tail";
    r.commit(r.work, { [f]: withEntry(pr) }, "pr");
    r.commit(r.origin, { [f]: withEntry(main) }, "main");
    const res = r.run(["--no-gen"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    expect(readFileSync(join(r.work, f), "utf8")).toBe(withEntry(`${pr}\n${main}`));
  });

  it("a package's CHANGELOG follows the same rule: two insertions are united, two edits of one entry stop", () => {
    const three = "packages/archlang-3d/CHANGELOG.md";
    const vscode = "editors/vscode/CHANGELOG.md";
    const r = setup({ ...BASE, [three]: CHANGELOG_BASE, [vscode]: CHANGELOG_BASE });
    r.commit(r.work, { [three]: withEntry("- branch entry"), [vscode]: withEntry("- branch entry") }, "pr");
    r.commit(r.origin, { [three]: withEntry("- main entry"), [vscode]: withEntry("- main entry") }, "main");
    const res = r.run(["--no-gen", "--json"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    expect(res.json()).toMatchObject({ scripted: [vscode, three], hand: [], focus: { overlap: [] } });
    for (const f of [three, vscode]) {
      const text = readFileSync(join(r.work, f), "utf8");
      expect(text.match(/^- .*$/gm)?.sort(), f).toEqual([
        "- base entry",
        "- branch entry",
        "- main entry",
        "- old entry",
      ]);
      expect(text).not.toMatch(/^[<=>|]{7}/m);
    }
    r.commit(r.work, { [three]: CHANGELOG_BASE.replace("- base entry", "- base entry, by the PR") }, "reword");
    r.commit(r.origin, { [three]: CHANGELOG_BASE.replace("- base entry", "- base entry, on main") }, "reword");
    const head = r.git(r.work, "rev-parse", "HEAD");
    const stopped = r.run(["--no-gen"]);
    expect(stopped.code).toBe(2);
    expect(stopped.err.join("\n")).toContain(`  ${three}`);
    expect(stopped.err.join("\n")).not.toContain(`resolved ${three}`);
    expect(r.git(r.work, "rev-parse", "HEAD")).toBe(head);
  });

  it("keeps both causes when a misplaced line also has a relative link", () => {
    const io = { names: () => [], git: () => "@@ -1 +1,2 @@\n ## [1.0.0]\n+- [guide](docs/testing.md)\n" };
    const verdict = syncMain.changelogVerdicts(io, []);
    expect(verdict.reason).toContain("relative link");
    expect(verdict.reason).toContain("[Unreleased]");
  });

  it("reports relative Release links to the train and gives sync the matching correction", () => {
    const r = setup(BASE);
    r.commit(r.work, { "CHANGELOG.md": withEntry("- [guide](docs/testing.md)") }, "branch");
    r.commit(r.origin, { "src/a.txt": "advanced\n" }, "main");
    const res = r.run(["--no-gen"]);
    expect(res.code).toBe(2);
    const said = res.err.join("\n");
    expect(said).toContain("relative link");
    expect(said).not.toContain("move the branch's lines");
    expect(said).not.toContain("--changelog-exempt");
    const io = { names: () => [], git: (...args: string[]) => r.git(r.work, ...args) };
    const verdict = syncMain.changelogVerdicts(io, ["--cached", "MERGE_HEAD"]);
    expect(verdict.reason).toContain("relative link");
    expect(verdict.reason).not.toContain("[Unreleased]");
    r.write(r.work, {
      "CHANGELOG.md": withEntry("- [guide](https://github.com/ChanMeng666/archlang/blob/main/docs/testing.md)"),
    });
    r.git(r.work, "add", "CHANGELOG.md");
    expect(r.run(["--continue", "--no-gen"]).code).toBe(0);
  });

  it("a package entry the merge leaves inside a just-released section stops the sync, naming that file", () => {
    const three = "packages/archlang-3d/CHANGELOG.md";
    const r = setup({ ...BASE, [three]: CHANGELOG_BASE });
    r.commit(r.work, { [three]: withEntry("- branch entry"), "CHANGELOG.md": withEntry("- root entry") }, "pr");
    const released = CHANGELOG_BASE.replace("## [Unreleased]\n", "## [Unreleased]\n\n## [1.1.0] - 2026-02-01\n");
    r.commit(r.origin, { [three]: released }, "release 1.1.0");
    const res = r.run(["--no-gen"]);
    const said = res.err.join("\n");
    expect(res.code).toBe(2);
    expect(said).toMatch(
      /packages\/archlang-3d\/CHANGELOG\.md:\d+: added under "## \[1\.1\.0\] - 2026-02-01": - branch entry/,
    );
    expect(said).toContain(`\`git add ${three}\``);
    expect(said).not.toContain("- root entry");
    expect(r.run(["--continue", "--no-gen", "--changelog-exempt"]).code).toBe(0);
  });

  it("a branch entry the merge leaves inside a just-released section stops the sync, uncommitted", () => {
    const r = setup(BASE);
    r.commit(r.work, { "CHANGELOG.md": withEntry("- branch entry") }, "pr");
    const released = CHANGELOG_BASE.replace("## [Unreleased]\n", "## [Unreleased]\n\n## [1.1.0] - 2026-02-01\n");
    r.commit(r.origin, { "CHANGELOG.md": released }, "release 1.1.0");
    const oldHead = r.git(r.work, "rev-parse", "HEAD");
    const res = r.run(["--no-gen"]);
    expect(res.code).toBe(2);
    expect(res.err.join("\n")).toContain('added under "## [1.1.0] - 2026-02-01": - branch entry');
    expect(res.err.join("\n")).toContain("--changelog-exempt");
    expect(res.err.join("\n")).toContain("npm run sync:main -- --continue --no-gen --changelog-exempt");
    expect(r.git(r.work, "rev-parse", "HEAD")).toBe(oldHead);
    expect(r.git(r.work, "rev-parse", "-q", "--verify", "MERGE_HEAD")).toMatch(/^[0-9a-f]{40}$/);
    // Moving the line under [Unreleased] and continuing commits it; CHANGELOG is records, not a hand conflict.
    r.write(r.work, {
      "CHANGELOG.md": released.replace("## [Unreleased]\n", "## [Unreleased]\n\n- branch entry\n"),
    });
    r.git(r.work, "add", "CHANGELOG.md");
    const done = r.run(["--continue", "--no-gen", "--json"]);
    expect(done.code, done.err.join("\n")).toBe(0);
    expect(done.json()).toMatchObject({
      oldHead,
      hand: [],
      focus: { overlap: [], hand: [], importLinked: [], changedExports: [], changedExportBodies: [] },
    });
  });

  it("keeps each dirty status on its own line and escapes the filename only once", () => {
    const r = setup({ ...BASE, "src/80%.ts": "base\n" });
    r.write(r.work, { "src/80%.ts": "edit\n", "src/b.txt": "edit\n" });
    const dirty = r.run(["--no-gen"]);
    expect(dirty.code).toBe(1);
    const log = dirty.err.join("\n");
    expect(log).toMatch(/M src\/80%25\.ts\n[^\n]*M src\/b\.txt/);
    expect(log).not.toContain("%0A");
  });

  it("refuses on main, with tracked changes, or with --continue and no merge", () => {
    const r = setup(BASE);
    r.write(r.work, { "src/a.txt": "dirty\n" });
    const dirty = r.run(["--no-gen"]);
    expect(dirty.code).toBe(1);
    expect(dirty.err.join("\n")).toContain("changes to tracked files");
    r.git(r.work, "checkout", "-q", "--", "src/a.txt");
    expect(r.run(["--continue", "--no-gen"]).code).toBe(1);
    r.git(r.work, "checkout", "-q", "main");
    const onMain = r.run(["--no-gen"]);
    expect(onMain.code).toBe(1);
    expect(onMain.err.join("\n")).toContain("refusing: on main");
  });
});

/**
 * Law 3 compares TREES: what main brought (merge base to main) and the merged head against the pre-sync
 * head; no record and no import scan. A hand edit staged during `--continue` shows up as a path like any
 * other, and a resolution that drops main's code shows up as what main brought.
 */
describe("law 3 on a throwaway repository", { timeout: 60_000 }, () => {
  const notNeeded = (oldHead: string) =>
    `law 3: no new review needed (main brought only low-tier paths, and the merged head differs from ${oldHead} only in low-tier paths)`;

  it("main moved by records, a record resolved by hand: no new review, the hand file, the re-pin (text mode)", () => {
    const r = setup(BASE);
    r.commit(r.work, { "src/a.txt": "A\n", "docs/plans/notes.md": ends("PR", "five") }, "pr (medium tier)");
    r.commit(r.origin, { "docs/plans/notes.md": ends("MAIN", "five"), "docs/plans/x/cards.md": "card\n" }, "records");
    const oldHead = r.git(r.work, "rev-parse", "HEAD");
    expect(r.run(["--no-gen"]).code).toBe(2);
    r.write(r.work, { "docs/plans/notes.md": ends("BOTH", "five") });
    r.git(r.work, "add", "docs/plans/notes.md");
    const res = r.run(["--continue", "--no-gen"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    const head = r.git(r.work, "rev-parse", "HEAD");
    expect(res.out.slice(1)).toEqual([
      "hand-resolved conflicts:",
      "  docs/plans/notes.md",
      `head: ${head}`,
      notNeeded(oldHead),
      `re-pin (one comment, if \`reviewed ${oldHead}\` is the PR's newest approval and no \`withdrawn\` is newer):`,
      `reviewed ${head}`,
      `re-pinned from reviewed ${oldHead}: the merge with main changed only low-tier paths`,
    ]);
  });

  it("main brought a code file, the merge otherwise clean: a new review, no re-pin, the focus block (--json)", () => {
    const r = setup(BASE);
    r.commit(r.work, { "docs/plans/notes.md": ends("ONE", "five") }, "pr (low tier)");
    r.commit(r.origin, { "docs/plans/x/cards.md": "card\n", "src/b.txt": "B\n" }, "main");
    const res = r.run(["--no-gen", "--json"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    expect(res.json().law3).toEqual({
      required: true,
      line: "law 3: new review needed (main brought src/b.txt)",
      repin: null,
    });
    expect(res.json().focus).not.toBeNull();
  });

  it("a resolution that drops main's code asks for the review (both edit a code file, resolved --ours)", () => {
    const r = setup(BASE);
    r.commit(r.work, { "src/a.txt": "pr\n" }, "pr");
    r.commit(r.origin, { "src/a.txt": "main's fix\n" }, "main");
    expect(r.run(["--no-gen"]).code).toBe(2);
    r.git(r.work, "checkout", "--ours", "--", "src/a.txt");
    r.git(r.work, "add", "src/a.txt");
    const res = r.run(["--continue", "--no-gen"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    // The merged tree equals the pin's, so only what main brought can tell; the focus block names the file.
    expect(r.git(r.work, "diff", "--name-only", "HEAD^1", "HEAD")).toBe("");
    expect(res.out).toContain("law 3: new review needed (main brought src/a.txt)");
    expect(res.out).toContain("    src/a.txt");
    expect(res.out.join("\n")).not.toContain("re-pin");
  });

  it("main's code fix reverted while resolving a records conflict asks for the review", () => {
    const r = setup(BASE);
    r.commit(r.work, { "docs/plans/notes.md": ends("PR", "five"), "src/new.ts": "export const n = 1;\n" }, "pr");
    r.commit(r.origin, { "docs/plans/notes.md": ends("MAIN", "five"), "src/b.txt": "fixed\n" }, "main");
    expect(r.run(["--no-gen"]).code).toBe(2);
    r.write(r.work, { "docs/plans/notes.md": ends("BOTH", "five") });
    r.git(r.work, "add", "docs/plans/notes.md");
    r.git(r.work, "checkout", "HEAD", "--", "src/b.txt");
    const res = r.run(["--continue", "--no-gen", "--json"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    expect(r.git(r.work, "diff", "--name-only", "origin/main", "HEAD", "--", "src/b.txt")).toBe("src/b.txt");
    expect(res.json().law3).toMatchObject({
      required: true,
      line: "law 3: new review needed (main brought src/b.txt)",
    });
  });

  it("two merge bases (a criss-cross), records only: a new review", () => {
    const r = setup(BASE);
    r.commit(r.work, { "docs/plans/a.md": "a\n" }, "P1");
    r.git(r.work, "push", "-q", "origin", "feat:feat");
    r.commit(r.origin, { "docs/plans/b.md": "b\n" }, "M1");
    const m1 = r.git(r.origin, "rev-parse", "HEAD");
    r.git(r.origin, "merge", "-q", "--no-ff", "-m", "M2: main merges P1", "feat");
    r.git(r.work, "fetch", "-q", "origin");
    r.git(r.work, "merge", "-q", "--no-ff", "-m", "P2: the PR merges M1", m1);
    r.commit(r.origin, { "docs/plans/c.md": "c\n" }, "M3");
    r.git(r.work, "fetch", "-q", "origin");
    expect(r.git(r.work, "merge-base", "--all", "HEAD", "origin/main").split("\n")).toHaveLength(2);
    const res = r.run(["--no-gen", "--json"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    expect(res.json().law3).toMatchObject({
      required: true,
      line: "law 3: new review needed (what main brought could not be read (2 merge bases))",
    });
  });

  /** A branch `lowbr` off the base adding one record, and main's tip fetched; returns main's tip. */
  const withLowBranch = (r: ReturnType<typeof setup>) => {
    r.git(r.work, "checkout", "-q", "-b", "lowbr", "main");
    r.commit(r.work, { "docs/plans/other.md": "other\n" }, "lowbr");
    r.git(r.work, "checkout", "-q", "feat");
    r.git(r.work, "fetch", "-q", "origin");
    return r.git(r.work, "rev-parse", "origin/main");
  };

  it("an octopus merge this script did not start (no record) asks for the review", () => {
    const r = setup(BASE);
    r.commit(r.work, { "src/a.txt": "A\n" }, "pr");
    r.commit(r.origin, { "src/b.txt": "main's fix\n" }, "main");
    withLowBranch(r);
    r.git(r.work, "merge", "-q", "--no-commit", "lowbr", "origin/main");
    r.git(r.work, "checkout", "HEAD", "--", "src/b.txt");
    const res = r.run(["--continue", "--no-gen", "--json"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    expect(r.git(r.work, "rev-list", "--parents", "-n", "1", "HEAD").split(" ")).toHaveLength(4);
    expect(r.git(r.work, "diff", "--name-only", "origin/main", "HEAD", "--", "src/b.txt")).toBe("src/b.txt");
    expect(res.json().law3).toMatchObject({
      required: true,
      line: "law 3: new review needed (no record that this script started the merge (sync-main.json was missing or did not match))",
    });
  });

  it("an octopus merge with a matching record asks for the review by its parents, records only", () => {
    const r = setup(BASE);
    r.commit(r.work, { "src/a.txt": "A\n" }, "pr");
    r.commit(r.origin, { "docs/plans/x/cards.md": "card\n" }, "records");
    const oldHead = r.git(r.work, "rev-parse", "HEAD");
    const mainHead = withLowBranch(r);
    const low = r.git(r.work, "rev-parse", "lowbr");
    r.git(r.work, "merge", "-q", "--no-commit", "origin/main", "lowbr");
    // The record a stopped sync of origin/main would have left: the octopus matches it.
    const statePath = join(r.work, r.git(r.work, "rev-parse", "--git-path", "sync-main.json"));
    const base = r.git(r.work, "merge-base", oldHead, mainHead);
    const record = { branch: "feat", oldHead, base, mainHead, scripted: [], hand: [], recorded: true };
    writeFileSync(statePath, JSON.stringify(record));
    const res = r.run(["--continue", "--no-gen", "--json"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    expect(res.json().law3).toMatchObject({
      required: true,
      line: `law 3: new review needed (the merged head's parents are ${oldHead} ${mainHead} ${low}, not ${oldHead} ${mainHead})`,
    });
  });

  it("parentsRefusal: exactly the pre-sync head and the measured commit, read from a real merge", () => {
    const r = setup(BASE);
    r.commit(r.work, { "src/a.txt": "A\n" }, "pr");
    r.commit(r.origin, { "docs/plans/x/cards.md": "card\n" }, "records");
    const oldHead = r.git(r.work, "rev-parse", "HEAD");
    const res = r.run(["--no-gen", "--json"]);
    expect(res.json().law3.required).toBe(false);
    const head = r.git(r.work, "rev-parse", "HEAD");
    const measured = r.git(r.work, "rev-parse", "origin/main");
    const line = r.git(r.work, "rev-list", "--parents", "-n", "1", "HEAD");
    expect(parentsRefusal(line, { head, oldHead, measured })).toBeNull();
    // A two-parent merge whose second parent is not the measured commit.
    const other = r.git(r.work, "rev-parse", "origin/main~1");
    expect(parentsRefusal(line, { head, oldHead, measured: other })).toBe(
      `the merged head's parents are ${oldHead} ${measured}, not ${oldHead} ${other}`,
    );
    expect(parentsRefusal(line, { head, oldHead: other, measured })).toContain("the merged head's parents are");
    expect(parentsRefusal("", { head, oldHead, measured })).toBe(`the parents of ${head} could not be read`);
    expect(parentsRefusal(head, { head, oldHead, measured })).toBe(`the parents of ${head} could not be read`);
    // A listing that is there but is not a path list says so.
    expect(law3Refusal({ changed: { paths: [] }, brought: { paths: "src/a.ts" }, side: "main" })).toBe(
      "what main brought could not be read (not a path list: string)",
    );
  });

  it("sideDiff: zero merge bases, a missing commit, a cut-short listing all fail closed", () => {
    const r = setup(BASE);
    const gitRaw = (args: string[]) => spawnSync("git", args, { cwd: r.work });
    const a = r.git(r.work, "rev-parse", "HEAD");
    r.git(r.work, "checkout", "-q", "--orphan", "unrelated");
    r.commit(r.work, { "docs/plans/z.md": "z\n" }, "unrelated root");
    const z = r.git(r.work, "rev-parse", "HEAD");
    expect(sideDiff(gitRaw, a, z)).toEqual({ error: "0 merge bases" });
    expect(sideDiff(gitRaw, a, "1".repeat(40))).toEqual({ error: "git merge-base exited 128" });
    r.git(r.work, "checkout", "-q", "feat");
    r.commit(r.work, { "docs/plans/y.md": "y\n" }, "on feat");
    const y = r.git(r.work, "rev-parse", "HEAD");
    expect(sideDiff(gitRaw, a, y)).toEqual({ paths: ["docs/plans/y.md"] });
    const cut = (args: string[]) =>
      args[0] === "diff-tree" ? { status: 0, stdout: Buffer.from("docs/plans/y") } : gitRaw(args);
    expect(sideDiff(cut, a, y)).toEqual({ error: "the path list was cut short" });
  });

  it("a hand edit to code staged during --continue asks for the review, whatever the PR's tier", () => {
    for (const prFiles of [{}, { "src/pr.ts": "export const pr = 2;\n" }] as Files[]) {
      const r = setup(BASE);
      r.commit(r.work, { ...prFiles, "docs/plans/notes.md": ends("PR", "five") }, "pr");
      r.commit(r.origin, { "docs/plans/notes.md": ends("MAIN", "five") }, "records");
      expect(r.run(["--no-gen"]).code).toBe(2);
      // The conflict is in a low-tier file; src/a.txt is a code file neither side changed.
      r.write(r.work, { "docs/plans/notes.md": ends("BOTH", "five"), "src/a.txt": "a hand edit\n" });
      r.git(r.work, "add", "docs/plans/notes.md", "src/a.txt");
      const res = r.run(["--continue", "--no-gen", "--json"]);
      expect(res.code, res.err.join("\n")).toBe(0);
      expect(res.json().law3).toMatchObject({
        required: true,
        line: "law 3: new review needed (the merged tree differs from the pinned one in src/a.txt)",
      });
    }
  });

  it("a hand edit to a low-tier file only needs no new review (--json carries the verdict)", () => {
    const r = setup(BASE);
    r.commit(r.work, { "src/pr.ts": "export const pr = 2;\n", "docs/plans/notes.md": ends("PR", "five") }, "pr");
    r.commit(r.origin, { "docs/plans/notes.md": ends("MAIN", "five") }, "records");
    const oldHead = r.git(r.work, "rev-parse", "HEAD");
    expect(r.run(["--no-gen"]).code).toBe(2);
    r.write(r.work, { "docs/plans/notes.md": ends("BOTH", "five"), "docs/plans/other.md": "a hand note\n" });
    r.git(r.work, "add", "docs/plans/notes.md", "docs/plans/other.md");
    const res = r.run(["--continue", "--no-gen", "--json"]);
    expect(res.code, res.err.join("\n")).toBe(0);
    const j = res.json();
    expect(j.law3).toEqual({
      required: false,
      line: notNeeded(oldHead),
      repin: [
        `reviewed ${j.head}`,
        `re-pinned from reviewed ${oldHead}: the merge with main changed only low-tier paths`,
      ],
    });
  });

  it("a regenerated artifact asks for the review", () => {
    const r = setup(BASE);
    r.commit(r.work, { "src/a.txt": "A\n" }, "pr");
    r.commit(r.origin, { "docs/plans/x/cards.md": "card\n" }, "records");
    const regen = (root: string) => {
      writeFileSync(join(root, "gen/out.txt"), "regenerated\n");
      return true;
    };
    const res = r.run(["--json"], regen);
    expect(res.code, res.err.join("\n")).toBe(0);
    expect(res.json().law3).toMatchObject({
      required: true,
      line: "law 3: new review needed (the merged tree differs from the pinned one in gen/out.txt)",
    });
  });

  it("treeDiff: a rename lists both names, a deletion, a mode change and an unnamed path are listed; it fails closed", () => {
    const r = setup(BASE);
    const gitRaw = (args: string[]) => spawnSync("git", args, { cwd: r.work });
    const head = () => r.git(r.work, "rev-parse", "HEAD");
    const step = (change: () => void) => {
      const from = head();
      change();
      r.git(r.work, "commit", "-q", "-m", "step");
      return treeDiff(gitRaw, from, head());
    };
    const renamed = step(() => r.git(r.work, "mv", "src/pr.ts", "docs/plans/pr.md"));
    expect([...renamed.paths].sort()).toEqual(["docs/plans/pr.md", "src/pr.ts"]);
    expect(lowTierOnly(renamed.paths).offending).toEqual(["src/pr.ts"]);
    expect(step(() => r.git(r.work, "rm", "-q", "src/a.txt"))).toEqual({ paths: ["src/a.txt"] });
    expect(step(() => r.git(r.work, "update-index", "--chmod=+x", "src/b.txt"))).toEqual({ paths: ["src/b.txt"] });
    r.write(r.work, { "weird/file": "x\n" });
    const unnamed = step(() => r.git(r.work, "add", "weird/file"));
    expect(lowTierOnly(unnamed.paths)).toEqual({ ok: false, offending: ["weird/file"] });

    const a = head();
    const b = r.git(r.work, "rev-parse", "HEAD~1");
    const missing = "1".repeat(40);
    expect(treeDiff(gitRaw, missing, a)).toEqual({ error: `commit ${missing} is missing` });
    expect(treeDiff(gitRaw, a, "HEAD")).toEqual({ error: "commit HEAD is missing" });
    // A git failure, a throw, a listing cut short, and an empty listing for different trees.
    const faking = (fake: (args: string[]) => unknown) => (args: string[]) =>
      args[0] === "diff-tree" ? fake(args) : gitRaw(args);
    expect(
      treeDiff(
        faking(() => ({ status: 128, stdout: Buffer.from("") })),
        b,
        a,
      ),
    ).toEqual({
      error: "git diff-tree exited 128",
    });
    const thrown = faking(() => {
      throw new Error("spawn git ENOBUFS");
    });
    expect(treeDiff(thrown, b, a)).toEqual({ error: "spawn git ENOBUFS" });
    expect(
      treeDiff(
        faking(() => ({ status: 0, stdout: Buffer.from("src/a.txt\0weird/fi") })),
        b,
        a,
      ),
    ).toEqual({
      error: "the path list was cut short",
    });
    expect(
      treeDiff(
        faking(() => ({ status: 0, stdout: Buffer.from("") })),
        b,
        a,
      ),
    ).toEqual({
      error: "no path is listed, yet the trees differ",
    });
    expect(treeDiff(gitRaw, a, a)).toEqual({ paths: [] });
  });
});
