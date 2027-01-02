#!/usr/bin/env node
/**
 * `npm run check:quick` — the local pre-push check. GitHub CI is the full gate (`npm run check`,
 * every platform, e2e, 3D); this script only catches the cheap mistakes before a CI round trip,
 * and it must stay cheap: it never grows into the full suite.
 *
 * It reports independent preflight failures together, before planning the tests or running any step: a tool that is
 * not the version `package-lock.json` pins (`wrongTools`), a new file `git add` has not seen (`unseenFiles`), and a `docs:build` already using `dist/` (`scripts/dist-lock.mjs`).
 * It also measures each changed page that has a size cap (`scripts/byte-caps.mjs`): one over it is refused, the
 * others are printed with what is left. An added line the nightly secret scan is likely to take for a key is named, with what
 * to do, and fails nothing (`scripts/digest-rows.mjs`).
 * Where a typecheck reads the core through `dist/`, a `dist/` that is missing or was built from another `src/` is refused too
 * (`scripts/dist-fresh.mjs`): it would fail minutes later on errors no source has (RM9.629). `npm run build` clears it, and
 * step 5 then reuses that build.
 *
 * What it runs, all on the files this branch changed (against the merge base with origin/main,
 * plus uncommitted and untracked files), the cheap checks first:
 *   1. Flag stale 3D source hashes (including edits to comments). Biome on the changed files it can read.
 *      With `CHANGELOG.md` changed, the links of its newest section: a Release copies it, so each is absolute.
 *   2. `check:drift`, unless every change is a test-folder file no generator reads or writes
 *      (`driftWanted`: gen:test-index and gen:surface scan test code, and gen:workspace-seams
 *      reads test/workspace-seams.allow.ts).
 *   3. tsc: `tsconfig.json` (src) or `tsconfig.dev.json` (src + test/eval/dataset/scripts/bench),
 *      whichever the changes need, and `typecheck` in each changed workspace. The last two resolve the
 *      core through `dist/`: without it, or with one built from another `src/`, the gate stops at once and
 *      says to run `npm run build` (only step 5 builds, after everything else has run).
 *      When a file under `src/` changed, the offline golden gate too (`npm run eval:ci`, about 3 s, no network,
 *      nothing written): a new lint rule moves a golden's warning count, which no test here reads (RM9.591).
 *   4. The tests, in three groups split as needed for cmd.exe: the cheap whole-tree and text guards; the test files this branch
 *      itself changed, all of them whatever `--max` is; then the rest. When the branch merges another one that
 *      is not in the base (a train head), the files that branch brought are not its own, and the plan names the
 *      `--base` that leaves them out.
 *      What is picked: the changed test files, then the tests that import a changed or deleted file (or
 *      open a changed doc or data file by name; a `README.md` or `CHANGELOG.md` only by a path
 *      that resolves to it), nearest first by import distance, up to `--max` files (default 20).
 *      The cut is printed; CI runs the rest.
 *      When a change is under `examples/` or is a `docs/**\/*.md`, the directory-scanning guards for
 *      that folder come right after the changed test files and before the import-distance tests:
 *      a corpus digest or docs tripwire lists the folder and never names the file, so the import
 *      graph cannot reach it (five PRs went red that way on 2026-10-28). See `scanningGuards`.
 *      `--max` caps exactly that list: the branch's own changed test files, the directory-scanning
 *      guards and the import-distance tests, together and in that order. The five `ALWAYS_GUARDS`
 *      run for every change. Adding a path also runs ignore-generators beyond the cap: a generated-file
 *      wildcard can hide a new hand-written file anywhere. The other extras run beyond `--max`, each group under its own budget:
 *      scanners a changed `src/`, `scripts/`, `eval/`, `test/`, `packages/`, `.claude/`, `playground/` or `editors/` file wakes (`treeGuards`;
 *      up to 36 files, calibrated scanners first by charged cost, then the others in tree rank order.
 *      Scans under 1 recorded second cost a slot only. The paid prefix stops at 55 seconds), the tests named after a
 *      changed module (`namedTests`; at most 5 files and 50 recorded seconds), the tests the CLI manifest, a
 *      diagnostic text or lint rule, a stair's reading, a `describe` fact or a browser test file wakes (`WAKE_RULES`; no cap), the text guards CI failed on in #848, each woken only by its own
 *      inputs (`textGuards`; no cap beyond the three files): `lint-fix-texts` by the error catalogue,
 *      `src/fix-producers.ts` or a `src/` module whose own text composes fix text (`composesFixText`), `opaque-literal-guard` by `.gitleaksignore`,
 *      a path it names, the IndexNow key or the catalogue, `docs-flags` by a page that test reads (deleted
 *      or renamed away too), both by a module they import; and, for a change under `src/`, the reachable tests, distinct surfaces first,
 *      that pin their output over the examples corpus (`corpusPins`; within `--pins` recorded seconds); and the
 *      tests whose expectations are written by hand, the snapshots and those named after a changed module that the
 *      rules above left out (`handTests`; within 60 recorded seconds, and besides them each changed module's nearest
 *      named test and up to 15 seconds of those its name starts). The ones that do not fit are named at the end.
 *      Last come the tests named after the folder of a changed module (`folderTests`; 80 recorded seconds a folder) and
 *      those named after what the changed lines speak of (`lineTests`; 50 recorded seconds; card TR62).
 *      A change to code under `src/` also runs every test of how `src/` is put together that costs up to 8 recorded seconds
 *      and that no rule above took: it scans the sources, walks their imports or asks the TypeScript checker
 *      (`structureTests`; no slot, no shared budget; card TR59). A dearer one that nothing runs is named at the end.
 *      `release-compat` runs beyond the cap for changes to .ts files reached from the public core entry or the test itself, including MCP tools.
 *      `public-surface` runs for the core entry graph and its surface map. Tests that check published samples
 *      for warnings run for lint, finish and repair inputs and the sample sources they read. Neither costs a slot.
 *      Together they have 80 recorded seconds. The surface and four regression checks always run when
 *      triggered. The rest fit cheapest first, with each omission named at the end.
 *      The offline tool checks use spare named-test and sample budgets after these picks, counting a suite only once.
 *      An edit to src/index.ts always selects the public reader inventory. Walkability and dimension
 *      regressions left to CI are named on the exit line, including in --list.
 *      All of it is in `scripts/gate-select.mjs`.
 *      A changed module that decides the core's geometry also runs the 3D package's tests that hold a pinned value
 *      (`pins3d`; within 100 recorded seconds, the ones left out named at the end; RM9.602), and so does a changed module
 *      of the package's own `src/`, for those of them that import it (RM9.629).
 *      Then a test file the branch changed fails the gate when one of its tests took over 1.5 s under
 *      vitest's default limit, or half or more of a limit it was given, as that one passes the limit on Windows
 *      (`scripts/slow-tests-reporter.mjs`, RM9.591, RM9.629).
 *   5. When a changed file is part of the built playground (`scripts/import-closure.mjs`, read off the imports):
 *      `size:embed` checks startup content and three path budgets. It fails on forbidden markers or a budget
 *      overrun and warns under 500 bytes of headroom.
 *      It reuses a `dist/` recorded as built from this source: 7 s, else 36 s (2026-12, four cores; RM9.602).
 *      On a Node the playground's Vite cannot run on (18) it is left to CI, said in the plan and at the end, no failure.
 * A step that never came up is said to have not started, not to have failed (card TR62): any step whose process could not
 * be made, and a vitest step whose reporter never spoke, as when cmd.exe refuses the command line. Another step that
 * cmd.exe refuses reads as failed, since its shell did come up; cmd.exe's own message is above it.
 * Every step runs whatever the ones before it did, and the end names each that failed: a moved pin in the first
 * test run no longer hides the related tests in the last (RM9.573). The exit code is the first failing step's.
 *
 * It also refuses an unfinished merge (MERGE_HEAD or SQUASH_MSG) or missing required guards; every refusal is exit 2.
 *
 * Flags: `--help` (print the flags, run nothing), `--base <ref>` (default origin/main), `--max <n>` (default 20), `--pins <secs>` (default 35),
 * `--fix` (let Biome write its fixes), `--no-drift`, `--no-tests`, `--digests` (last, also run the optional
 * `npm run digest:preview`: the 64-hex digest pins of the core's and the 3D package's tests, without vitest; snapshot laws
 * are not covered; minutes, not seconds; card TR12), `--list` (print the plan, run nothing). Without
 * `--digests`, a change under `src/` or to a shared digest table prints the line that names it. One child process at a time.
 * `--only <test file>...` (repeatable) runs the named test files and nothing else, under the same lock and the same
 * tool check (vitest reads a path as a substring, so the other files it matches are excluded and the run is compared with
 * its own report afterwards): to show that a new test is red without its fix, or to run a file the plan named and left out. It is
 * NOT the gate, so it says so and its last line is `check:quick --only EXIT=<code>`, never the gate's.
 * The gate's last line ends with `check:quick EXIT=<code>`. It can start with `NOT run here. CI will run`
 * and the names of reachable regression tests left out of the plan, including with `--list`.
 * A thrown error's trace comes first (`EXIT=1`, or `EXIT=2` if a refusal was already recorded).
 * A run killed by a signal (Ctrl+C, a timeout) or one whose imports fail to load prints no such line.
 * Read that as a failed run.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { BIOME_CHUNK_CHARS, biomeSteps } from "./biome-steps.mjs";
import { capLine, capsOf } from "./byte-caps.mjs";
import { branchDigestRows, digestRowReport } from "./digest-rows.mjs";
import { slowTestsReport } from "./slow-tests-reporter.mjs";
import { distNote, distState } from "./dist-fresh.mjs";
import { holdDist } from "./dist-lock.mjs";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  alwaysGuards,
  assetNote,
  digestTableNote,
  driftWanted,
  FOLDER_SECS,
  generatedArtifacts,
  HAND_SECS,
  LINE_SECS,
  linkedModules,
  PINS_3D_SECS,
  missingBuild,
  PIN_SECS as DEFAULT_PIN_SECS,
  SAMPLE_SECS,
  STRUCTURE_SECS,
  planTests,
  playgroundNodeMissing,
  unseenFiles,
  wrongTools,
} from "./gate-select.mjs";
import { playgroundInputs } from "./import-closure.mjs";
import { CODE, gitPaths, isTest, nearestTests as nearestTestsOf, selectionInputs } from "./nearest-tests.mjs";
import { checkQuickWorkspaces } from "./workspaces.mjs";

// Before anything else, and without the last line a reader takes for the gate's verdict (RM9.1056).
if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`Usage: npm run check:quick -- [flags]

The gate before a push: Biome, drift, typechecks and the tests nearest to what this branch changed.

  --base <ref>           what the branch is compared with (default origin/main)
  --only <test file>...  run the named test files and nothing else; this is not the gate
  --list                 print the plan, run nothing
  --max <n>              cap of the nearest tests (default 20)
  --pins <secs>          recorded seconds of corpus pins (default ${DEFAULT_PIN_SECS})
  --fix                  let Biome write its fixes
  --no-drift             skip the drift check
  --no-tests             skip the tests
  --digests              last, run digest:preview too (minutes)
  --help, -h             print this and run nothing

Exit: 0 passed, 2 refused before any step, else the first failing step's.`);
  process.exit(0);
}

// Keep refusals through a later exception (for example, an invalid workspace or tool manifest).
// Print them once on exit, even if the rest of preflight could not finish.
const problems = [];
let assets;
let unrunRegressions = [];

// The last line of every run, written synchronously so it follows everything a step printed. A thrown error
// prints its trace first (Node's own report would come after the exit handlers).
process.on("uncaughtException", (e) => {
  writeSync(2, `${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(problems.length > 0 ? 2 : 1);
});
// `--only` is not the gate, and its last line must not read as the gate's.
const ONLY = process.argv.includes("--only");
process.on("exit", (code) => {
  if (problems.length > 0) writeSync(2, `${problems.join("\n")}\n`);
  if (assets) writeSync(1, `check:quick: ${assets}\n`);
  const note = unrunRegressions.length ? `NOT run here. CI will run ${unrunRegressions.join(", ")}. ` : "";
  writeSync(1, `${note}check:quick${ONLY ? " --only" : ""} EXIT=${code}\n`);
});

// fileURLToPath decodes %20 etc., so a checkout under a path with spaces resolves correctly.
// The long form: a Windows path can hold an 8.3 short name (`C:\Users\RUNNER~1`), and Vite loads no file from a path
// with a `~` in it, so vitest started there reports every test file as missing.
const ROOT = realpathSync.native(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const MAX = Number(opt("--max", "20"));
const PIN_SECS = Number(opt("--pins", String(DEFAULT_PIN_SECS)));
const BASE = opt("--base", "origin/main");
const LIST = flag("--list");
// Test processes at once: two on a small machine, three where that still leaves a core free. Not all of them: a
// starved suite times out, and a session may have an editor or a browser beside the gate.
const FORKS = availableParallelism() >= 4 ? 3 : 2;

// Use the same headroom for cmd.exe and the npx wrapper as Biome. Count the whole command,
// including quotes, both reporters and any exclusions. Keep the unquoted names for --list and --only.
function vitestSteps(name, list, files, reporters) {
  const quote = (arg) => (process.platform === "win32" && /[\s^%&|<>()]/.test(arg) ? `"${arg}"` : arg);
  const cmd = "npx";
  const flags = ["vitest", "run", `--poolOptions.forks.maxForks=${FORKS}`, "--poolOptions.forks.minForks=1"];
  const fixed = [cmd, ...flags, ...reporters].join(" ").length;
  const tests = files.filter(isTest).map((file) => ({ file, lower: file.toLocaleLowerCase() }));
  const chunks = [];
  for (const file of list) {
    // Vitest treats a filter as a case-insensitive substring. Reserve space for the other
    // matches now, then drop exclusions for files selected in this very batch.
    const needle = file.toLocaleLowerCase();
    const over = tests.filter((t) => t.file !== file && t.lower.includes(needle));
    const arg = quote(file);
    const cost = arg.length + 1 + over.reduce((n, t) => n + quote(`--exclude=${t.file}`).length + 1, 0);
    let chunk = chunks.at(-1);
    if (!chunk || chunk.size + cost > BIOME_CHUNK_CHARS) {
      chunk = { size: fixed, names: new Set(), args: [], exclude: new Set() };
      chunks.push(chunk);
    }
    chunk.size += cost;
    chunk.names.add(file);
    chunk.args.push(arg);
    for (const t of over) chunk.exclude.add(t.file);
  }
  return chunks.map(({ names, args, exclude }, i) => {
    const part = chunks.length > 1 ? `, batch ${i + 1} of ${chunks.length}` : "";
    const extras = [...exclude].filter((f) => !names.has(f)).map((f) => quote(`--exclude=${f}`));
    const argv = [...flags, ...args, ...extras, ...reporters];
    return {
      name: `vitest: ${name} (${names.size} file${names.size === 1 ? "" : "s"}${part})`,
      cmd,
      args: argv,
      files: [...names],
      tooLong: [cmd, ...argv].join(" ").length > BIOME_CHUNK_CHARS,
      env: { FC_SCALE: process.env.FC_SCALE ?? "0.25" },
    };
  });
}

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
/** The unified diff of `src/`, uncommitted edits included. */
const gitDiff = (base) =>
  execFileSync("git", ["diff", "--no-color", "--no-ext-diff", "--unified=3", base, "--", "src"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
const lines = (s) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/** Explain when a tool is not the version `package-lock.json` pins: this run and CI would judge by different ones. */
function toolProblem() {
  const wrong = wrongTools(ROOT);
  if (wrong.length > 0) {
    const linked = linkedModules(ROOT);
    const fix =
      linked.length === 0
        ? "Run `npm ci` in this checkout (under a minute), then the gate again."
        : "Do NOT run `npm ci` yet: " +
          linked.map((l) => `${l.path} is a link to ${l.real ?? "a folder that is gone"}`).join("; ") +
          ", and `npm ci` would delete the packages there, through the link. Remove only the link first, never recursively: " +
          linked
            .map((l) =>
              process.platform === "win32"
                ? `\`[System.IO.Directory]::Delete('${l.path.replaceAll("'", "''")}')\` (PowerShell)`
                : `\`unlink '${l.path.replaceAll("'", "'\\''")}'\``,
            )
            .join(", ") +
          ". Then run `npm ci` in this checkout, and the gate again.";
    return (
      `\n✗ check:quick: ${wrong.map((t) => `${t.name} is ${t.installed ?? "not installed"}, package-lock.json pins ${t.locked}`).join("; ")}, ` +
      `so this run and CI would judge by different tools${wrong[0].at ? ` (read from ${wrong[0].at})` : ""}. ${fix}`
    );
  }
}

// Try the lock even on a refusal, so a competing build is named too. holdDist frees only
// our own lock on exit. No step, including a Biome fix, runs after a failed preflight.
function preflight() {
  const tools = toolProblem();
  if (tools) problems.push(tools);
  const dist = holdDist(ROOT, "check:quick");
  if (dist.stop !== undefined) problems.push(`\n✗ ${dist.stop}`);
  if (problems.length > 0) process.exit(2);
  return dist;
}

/** Run one step to its end; its exit code. `s.onFailedStart` is called when no process came up. */
function runStep(dist, s) {
  if (s.tooLong) {
    console.error(`${s.name} did not start: the command for ${s.files[0]} alone is too long.`);
    s.onFailedStart?.();
    return 1;
  }
  return dist.run(s.cmd, s.args, {
    cwd: ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, ...s.env },
    onFailedStart: s.onFailedStart,
  });
}

// ---- 0. `--only`: the named test files, not the gate --------------------------------------------
if (ONLY) {
  const named = [];
  for (const [i, a] of argv.entries()) {
    if (a !== "--only") continue;
    for (let j = i + 1; j < argv.length && !argv[j].startsWith("--"); j++)
      named.push(argv[j].replaceAll("\\", "/").replace(/^\.\//, ""));
  }
  const unknown = named.filter((f) => !isTest(f) || !existsSync(join(ROOT, f)));
  const other = argv.filter((a) => a.startsWith("--") && a !== "--only");
  if (named.length === 0 || unknown.length > 0 || other.length > 0) {
    console.error(
      other.length > 0
        ? `check:quick: --only takes test files and no other flag (${other.join(", ")}); nothing ran.`
        : `check:quick: --only needs test files by their path from the repository root` +
            `${unknown.length > 0 ? `; not one: ${unknown.join(", ")}` : ""}. Nothing ran.`,
    );
    process.exit(2);
  }
  const dist = preflight();
  const want = [...new Set(named)].sort();
  const report = mkdtempSync(join(tmpdir(), "check-quick-only-"));
  const out = join(report, "report.json");
  const files = gitPaths(ROOT, "ls-files", "-z", "--cached", "--others", "--exclude-standard");
  const steps = vitestSteps("only the files you named", want, files, [
    "--reporter=default",
    "--reporter=json",
    `--outputFile.json=${process.platform === "win32" ? `"${out}"` : out}`,
  ]);
  let status = 0;
  for (const step of steps) {
    const code = await runStep(dist, step);
    status ||= code;
    let ran = null;
    try {
      ran = JSON.parse(readFileSync(out, "utf8"))
        .testResults.map((r) => relative(ROOT, r.name).replaceAll("\\", "/"))
        .sort();
    } catch {}
    rmSync(out, { force: true });
    if (ran === null || JSON.stringify(ran) !== JSON.stringify(step.files)) {
      const extra = (ran ?? []).filter((f) => !step.files.includes(f));
      const missing = step.files.filter((f) => !ran?.includes(f));
      console.error(
        `\n✗ check:quick --only: ${ran === null ? "vitest left no report of what it ran (it did not start or stopped before reporting)" : "the files that ran are not the files you named"}` +
          `${extra.length > 0 ? `; ran unasked: ${extra.join(", ")}` : ""}${ran !== null && missing.length > 0 ? `; did not run: ${missing.join(", ")}` : ""}.`,
      );
      status ||= 1;
    }
  }
  rmSync(report, { recursive: true, force: true });
  console.log(
    `\ncheck:quick --only: ${status === 0 ? "passed" : "FAILED"}. This is NOT the gate: nothing but the named files ran. ` +
      "Run `npm run check:quick` before you push.",
  );
  process.exit(status);
}

// ---- 1. what changed -------------------------------------------------------------------------
// Until a merge is committed, HEAD's merge base is still the old one, so every file the merge brings in counts
// as this branch's change and takes the slots of its own tests: a green run that never ran them. Stop instead.
const inMerge = spawnSync("git", ["rev-parse", "-q", "--verify", "MERGE_HEAD"], { cwd: ROOT, encoding: "utf8" });
if (inMerge.status === 0) {
  console.error(
    "check:quick: a merge is in progress (MERGE_HEAD), so the merged-in files would count as this branch's " +
      "changes and push its own tests out of the plan. For sync:main, resolve and stage the files, then run " +
      "`npm run sync:main -- --continue`. Otherwise finish the merge and commit it (or `git merge --abort`). " +
      "Run `npm run check:quick` again before you push.",
  );
  process.exit(2);
}
// --squash leaves no MERGE_HEAD. Git keeps the message in this worktree's git directory.
if (existsSync(resolve(ROOT, git("rev-parse", "--git-path", "SQUASH_MSG")))) {
  console.error(
    "check:quick: unfinished squash merge (SQUASH_MSG). Its files would displace this branch's tests. " +
      "For a wanted squash, stage any resolutions and run `git commit`. For a sync, save your work, undo " +
      "the squash and run `npm run sync:main` from a clean branch. If the tree is clean and only a stale " +
      "message remains, remove the file printed by `git rev-parse --git-path SQUASH_MSG`.",
  );
  process.exit(2);
}
let mergeBase;
try {
  mergeBase = git("merge-base", "HEAD", BASE);
} catch {
  console.error(`check:quick: cannot find a merge base with ${BASE}; pass --base <ref>.`);
  process.exit(2);
}
// The added lines the nightly secret scan is likely to take for a key: said first, and again as the last thing before the end.
const digestReport = digestRowReport(branchDigestRows(ROOT, mergeBase));
if (digestReport !== undefined) console.error(`${digestReport}\n`);
// NUL delimiters keep non-ASCII paths literal in every inventory, including a train's own files.
const untracked = gitPaths(ROOT, "ls-files", "-z", "--others", "--exclude-standard");
const modified = gitPaths(ROOT, "diff", "-z", "--name-only", "--diff-filter=d", mergeBase, "--");
const changed = [...new Set([...modified, ...untracked])].filter(
  (f) => existsSync(join(ROOT, f)) && !f.startsWith(".claude/worktrees/"),
);
// The paths the branch deleted or renamed away (`--no-renames` splits a rename into a deletion and an
// addition): their importers and text guards need the same paths, relative to the same chosen merge base.
const gone = gitPaths(ROOT, "diff", "--name-only", "--no-renames", "--diff-filter=D", "-z", mergeBase, "--").filter(
  (f) => !existsSync(join(ROOT, f)) && !f.startsWith(".claude/worktrees/"),
);

// The files this branch wrote itself. A merged-in branch that the base does not hold (a train head) brings files
// that count as changed too; its own tests are not this branch's and must not push those out of the plan.
const range = `${mergeBase}..HEAD`;
const merges = lines(git("rev-list", "--first-parent", "--merges", "--parents", range)).map((l) => l.split(" "));
const foreignMerges = merges
  .map((ids) => ids[2])
  .filter((p) => spawnSync("git", ["merge-base", "--is-ancestor", p, BASE], { cwd: ROOT }).status !== 0);
const mine =
  foreignMerges.length === 0
    ? changed
    : (() => {
        const touched = new Set([
          ...gitPaths(ROOT, "log", "-z", "--first-parent", "--no-merges", "--format=", "--name-only", range),
          // A merge's own files: those whose merged text differs from both sides, its conflict resolutions.
          ...merges.flatMap(([m]) =>
            gitPaths(ROOT, "diff-tree", "-z", "--cc", "--name-only", "--no-commit-id", "-r", m),
          ),
          ...gitPaths(ROOT, "diff", "-z", "--name-only", "HEAD"),
          ...untracked,
        ]);
        return changed.filter((f) => touched.has(f));
      })();

const files = gitPaths(ROOT, "ls-files", "-z", "--cached", "--others", "--exclude-standard");
try {
  alwaysGuards(files, ROOT);
} catch (e) {
  problems.push(`check:quick: ${e.message}`);
}

if (problems.length === 0 && changed.length === 0 && gone.length === 0) {
  console.log(`check:quick: nothing changed against ${BASE}.`);
  process.exit(0);
}

try {
  assets = assetNote(ROOT, [...changed, ...gone]);
  if (assets) console.log(`check:quick: ${assets}`);
} catch (error) {
  problems.push(`check:quick: ${error.message}`);
}

// A page over its size cap fails CI minutes from now, and nothing below changes its size: say it first.
const caps = capsOf(ROOT, changed);
if (caps.length > 0) {
  console.log(`check:quick: size caps of the changed pages (scripts/byte-caps.mjs)`);
  for (const c of caps) console.log(`  - ${capLine(c)}`);
}
if (!LIST && caps.some((c) => c.left < 0)) {
  problems.push(
    "\n✗ check:quick: over a size cap. Cut the page, or move the detail to one without a cap; a raise is the owner's.",
  );
}

// --list still requires the guards to exist, but needs no installed tools, build or lock.
if (LIST && problems.length > 0) process.exit(2);

const WORKSPACES = checkQuickWorkspaces(ROOT); // package.json `workspaces`, scripts/workspaces.mjs
const DEV_ROOTS = /^(test|eval|dataset|scripts|bench)\//;

const artifacts = generatedArtifacts(ROOT);
const driftDue = !flag("--no-drift") && driftWanted([...changed, ...gone], artifacts);
const typechecks = [];
const codeChanged = changed.filter((f) => CODE.test(f));
if (codeChanged.some((f) => DEV_ROOTS.test(f))) {
  typechecks.push({
    name: "tsc (src + test, eval, dataset, scripts, bench)",
    cmd: "npx",
    args: ["tsc", "-p", "tsconfig.dev.json", "--noEmit"],
    needsBuild: true,
  });
} else if (codeChanged.some((f) => f.startsWith("src/"))) {
  typechecks.push({ name: "tsc (src)", cmd: "npx", args: ["tsc", "--noEmit"] });
}
// Every workspace's typecheck reads the core's built types, `packages/web-component`'s too: its own imports map to
// `src/`, but a test of its loads the MCP package's source, which takes `@chanmeng666/archlang/link` from `dist/`.
for (const ws of WORKSPACES) {
  if (codeChanged.some((f) => f.startsWith(`${ws}/`))) {
    typechecks.push({ name: `typecheck ${ws}`, cmd: "npm", args: ["-w", ws, "run", "typecheck"], needsBuild: true });
  }
}

const unbuilt = typechecks.find((s) => s.needsBuild);
let dist;
if (!LIST) {
  const unseen = unseenFiles(untracked);
  if (unseen.length > 0) {
    const them = unseen.length === 1 ? "it" : "them";
    problems.push(
      `\n✗ check:quick: ${unseen.length} new file${unseen.length === 1 ? " is" : "s are"} not in git's index, so CI will not have ${them} ` +
        `and the generators cannot see ${them}. Run \`git add ${unseen.slice(0, 5).join(" ")}${unseen.length > 5 ? " …" : ""}\`` +
        `${driftDue ? ", then `npm run gen:all` and `git add` what it regenerates" : ""}. Delete or move a scratch file instead.`,
    );
  }
  // A typecheck that resolves the core through `dist/` fails on every import without a build: say so, once.
  const missing = unbuilt ? missingBuild(ROOT) : [];
  if (missing.length > 0) {
    problems.push(
      `\n✗ check:quick: no build (${missing[0]} is missing), so "${unbuilt.name}" cannot resolve the core; run \`npm run build\` first ` +
        "(a gate stopped during its last step, size:embed, leaves it so).",
    );
  } else if (unbuilt) {
    // One built from another tree fails that typecheck minutes from now, on errors no source has.
    const state = distState(ROOT);
    if (state === "behind") problems.push(`\n✗ check:quick: ${distNote(state)}`);
  }
  dist = preflight();
}

const LINTABLE = /\.(ts|tsx|mts|cts|js|mjs|cjs|json|jsonc|css)$/;

// ---- 2. the import graph, for the nearest tests ----------------------------------------------
// `scripts/nearest-tests.mjs` (shared with the nightly mutant sampler, `scripts/mutants.mjs`).

// ---- 2b. the guards the import graph cannot reach --------------------------------------------
// `scripts/gate-select.mjs`: the always-run guards, directory-scanning guards, source-tree scanners, tests named after a changed
// module, corpus pins, the text guards (uncapped, each on its own inputs), and the list `planTests`
// builds from them.

// ---- 3. the plan -----------------------------------------------------------------------------
const steps = [];
const lintFiles = changed.filter((f) => LINTABLE.test(f));
// Chunked under cmd.exe's line limit, and given `--no-errors-on-unmatched` so a branch whose only lintable
// paths are ones biome skips goes on to the later steps (`scripts/biome-steps.mjs`, backlog SR.8).
steps.push(...biomeSteps(lintFiles, { fix: flag("--fix") }));

if (driftDue) {
  steps.push({
    name: "check:drift",
    cmd: "npm",
    args: ["run", "-s", "check:drift"],
    onFail:
      "If it printed `DRIFT:` lines, those files have just been regenerated in place: read their diff and `git add` them (staged is " +
      "enough, no commit needed), then run the gate again. Never edit one by hand: change its source and run `npm run gen:all`. " +
      "If it printed none, a generator failed: fix the error above first.",
  });
}

// The Release copies the newest section of the root CHANGELOG.md, where a relative link has nothing to resolve
// against. CI's `CHANGELOG under [Unreleased]` job was the first to say so (card TR62).
if (changed.includes("CHANGELOG.md")) {
  steps.push({
    name: "changelog links (the newest section, which a Release copies)",
    cmd: "node",
    args: ["scripts/check-changelog-unreleased.mjs", "--links"],
    onFail: "Write each link it names as the absolute address it gives.",
  });
}

steps.push(...typechecks);
const srcCodeChanged = codeChanged.some((f) => f.startsWith("src/"));
if (srcCodeChanged) {
  steps.push({
    name: "eval:ci (the offline golden gate)",
    cmd: "npm",
    args: ["run", "-s", "eval:ci", "--", "--no-write"],
    onFail:
      "Find the warning that moved in each golden it names. Right: change that golden's number in `eval/judge-fixture.json` " +
      "and say why. A false alarm: fix the rule, never the number.",
  });
}

let cutNote = "";
const unrunNotes = [];
const guardNotes = [];
const EXTRA_LABELS = {
  alwaysGuards: "cheap whole-tree guards, run for every change",
  treeGuards: "source-tree scanners",
  structureTests: `tests of how src/ is put together (all that cost up to ${STRUCTURE_SECS}s each)`,
  namedTests: "tests named after a changed module",
  textGuards:
    "text guards woken by their own inputs (catalogue, fix-text modules, .gitleaksignore paths, docs-flags pages)",
  wakeRules: "tests this kind of change has failed in CI",
  publishedSamples: `published samples checked for warnings (${SAMPLE_SECS}s including the public surface)`,
  handTests: "tests whose expectations are written by hand (snapshots, and tests named after a changed module)",
  folderTests: `tests named after a changed module's folder (within ${FOLDER_SECS}s of recorded time each)`,
  lineTests: `tests of what the changed lines speak of (within ${LINE_SECS}s of recorded time)`,
  pins3d: `the 3D package's pins this change can move (within ${PINS_3D_SECS}s of recorded time)`,
  corpusPins: `corpus pins reachable from src/ (within ${PIN_SECS}s of recorded time)`,
};
const snapshot = selectionInputs(ROOT, files);
if (!flag("--no-tests")) {
  const related = nearestTestsOf(ROOT, changed, gone, snapshot);
  // A rename can move an existing file under a generated-artifact wildcard. One new path wakes the whole guard.
  const added =
    gitPaths(ROOT, "diff", "--name-only", "--no-renames", "--diff-filter=A", "-z", mergeBase, "--").find(
      (f) => !f.startsWith(".claude/worktrees/"),
    ) ?? untracked[0];
  // `planTests` (`scripts/gate-select.mjs`): the capped list (the branch's own changed test files, the
  // directory-scanning guards, the nearest tests), then the extras the import graph ranks too far away.
  const plan = planTests({
    ROOT,
    inputs: snapshot,
    added,
    changed,
    mine,
    files,
    related,
    // Three context lines: an edit inside a block about plugins need not name one itself.
    diff: gitDiff(mergeBase),
    gone,
    max: MAX,
    pinSecs: PIN_SECS,
  });
  const { own, authored, woken, guards, guardPick, extras, picked, first, total, unrun, unrun3d, unrunSamples } = plan;
  const { unrunStructure, unrunSubjects } = plan;
  unrunRegressions = plan.unrunRegressions;
  const { run, skipped, cut } = plan.tools;
  guardNotes.push(
    `offline tool checks: ${run.length} selected, ${skipped} skipped (unrelated), ${cut.length} left to CI`,
    ...run.map((g) => {
      const note = g.file === "test/tools-remodel.test.ts" ? " (skips locally without Python)" : "";
      return `    + ${g.file} (${g.why ?? g.programs.join(", ")}, ${g.budget})${note}`;
    }),
  );
  if (cut.length) {
    unrunNotes.push(
      "Offline tool checks beyond the remaining named-test and sample budgets. CI runs them. " +
        "Run locally with `npm run check:quick -- --only <file>...`:\n" +
        cut.map((g) => `    NOT run: ${g.file} (${g.secs}s, ${g.why})`).join("\n"),
    );
  }
  if (total > picked.length) {
    cutNote = `ran ${picked.length} of ${total} related tests; CI runs the rest`;
  }
  if (unrun.length > 0) {
    unrunNotes.push(
      `NOT run, ${unrun.length} more test${unrun.length === 1 ? "" : "s"} with hand-written expectations that this change reaches (${HAND_SECS}s budget). ` +
        "CI runs them; `npm run check:quick -- --only <file>...` runs the ones you may have moved:\n" +
        unrun.map((g) => `    - ${g.file}${g.pinned ? " (npm run digest:preview runs it too)" : ""}`).join("\n"),
    );
  }
  if (unrunStructure.length > 0) {
    unrunNotes.push(
      `NOT run, ${unrunStructure.length} test${unrunStructure.length === 1 ? "" : "s"} of how src/ is put together, over ${STRUCTURE_SECS}s each. ` +
        "CI runs them; `npm run check:quick -- --only <file>...` runs them here:\n" +
        unrunStructure.map((g) => `    - ${g.file} (${g.secs}s recorded)`).join("\n"),
    );
  }
  if (unrunSubjects.length > 0) {
    unrunNotes.push(
      `NOT run, ${unrunSubjects.length} more test${unrunSubjects.length === 1 ? "" : "s"} named after a changed folder (${FOLDER_SECS}s budget each) or after what the changed lines speak of (${LINE_SECS}s budget). ` +
        "CI runs them; `npm run check:quick -- --only <file>...` runs the ones you may have moved:\n" +
        unrunSubjects.map((g) => `    - ${g.file} (${g.why})`).join("\n"),
    );
  }
  if (unrun3d.length > 0) {
    unrunNotes.push(
      `NOT run, ${unrun3d.length} more test${unrun3d.length === 1 ? "" : "s"} of the 3D package that pin${unrun3d.length === 1 ? "s" : ""} what this change can move (${PINS_3D_SECS}s budget). ` +
        "CI runs them; `npm run check:quick -- --only <file>...` runs them here:\n" +
        unrun3d.map((g) => `    - ${g.file} (${g.secs}s recorded)`).join("\n"),
    );
  }
  if (unrunSamples.length > 0) {
    unrunNotes.push(
      `Published samples beyond the ${SAMPLE_SECS}s budget. CI runs them. Run locally with \`npm run check:quick -- --only <file>...\`:\n` +
        unrunSamples.map((g) => `    NOT run: ${g.file} (${g.secs}s)`).join("\n"),
    );
  }
  if (woken.length > 0) {
    guardNotes.push(
      `directory-scanning guards for ${woken.map((s) => s.why).join(" and ")}: ` +
        `${guardPick.length} of ${guards.length} take ${guardPick.length} of the ${MAX} slots` +
        (own.length > 0 ? ` (after ${own.length} changed test file${own.length === 1 ? "" : "s"})` : ""),
      ...guardPick.map((g) => `    + ${g.file} (${g.why})`),
    );
  }
  for (const [rule, label] of Object.entries(EXTRA_LABELS)) {
    const list = extras.filter((e) => e.rule === rule);
    if (list.length > 0) {
      guardNotes.push(
        `${label}: ${list.length} beyond the ${MAX}-file cap`,
        ...list.map((g) => `    + ${g.file} (${g.why})`),
      );
    }
  }
  const early = new Set([...first, ...authored]);
  for (const [what, list] of [
    ["the cheap whole-tree and text guards", first],
    ["the test files this branch changed", authored.filter((f) => !first.includes(f))],
    ["the rest", picked.filter((f) => !early.has(f))],
  ]) {
    const reporters = ["--reporter=default", "--reporter=./scripts/slow-tests-reporter.mjs"];
    for (const step of vitestSteps(what, list, files, reporters)) steps.push({ ...step, slowTests: true });
  }
}

// The 64-hex digest pins the corpus-pin budget leaves to CI (card TR12): optional, as it takes minutes.
if (flag("--digests")) {
  steps.push({
    name: "digest:preview (the 64-hex digest pins of the core and 3D tests, no vitest)",
    cmd: "npm",
    args: ["run", "-s", "digest:preview"],
  });
} else if (srcCodeChanged) {
  guardNotes.push(
    "a src/ change can move 64-hex digest pins this gate does not run: the optional `npm run digest:preview` " +
      "(or `check:quick -- --digests`) lists the moved ones; snapshot laws and CI's other checks stay CI's",
  );
}

// Last, and never beside another step: a build of the core empties `dist/`, which the typechecks and some tests read.
const inputs = playgroundInputs(ROOT, snapshot);
const shipped = changed.find((f) => inputs.has(f));
const needsNode = shipped === undefined ? undefined : playgroundNodeMissing(ROOT);
const unsizedNote =
  needsNode === undefined
    ? undefined
    : `the playground's size was NOT measured: its build needs Node ${needsNode}, this is ${process.version}. CI measures it ` +
      `(this change is part of it: ${shipped})`;
if (unsizedNote !== undefined) guardNotes.push(unsizedNote);
if (shipped !== undefined && unsizedNote === undefined) {
  // The record of `dist/` holds `src/` and the build's config, not the packages it was built with.
  const packages = changed.some((f) => f === "package.json" || f === "package-lock.json");
  steps.push({
    name: `size:embed (playground startup content and three path budgets; it holds ${shipped})`,
    cmd: "npm",
    args: ["run", "-s", "size:embed", "--", "--brief", ...(packages ? [] : ["--reuse-dist"])],
    onFail:
      "A line naming a chunk and marker means that code must stay off the startup path. Remove the marker or load it on demand. " +
      "Over a budget: CI's startup-chunks test fails on the same numbers. Make the change smaller (`npm run size:estimate` compares " +
      "with the base in seconds, `npm run size:embed -- --no-build` lists the chunks); a raise is the owner's. " +
      "No sizes above: the build failed, and `dist/` may be gone until `npm run build` passes.",
  });
}

const tableNote = flag("--digests") ? undefined : digestTableNote([...changed, ...gone]);
if (tableNote) guardNotes.push(tableNote);

console.log(`check:quick: ${changed.length} changed files against ${BASE} (${mergeBase.slice(0, 8)})`);
for (const s of steps) console.log(`  - ${s.name}`);
if (foreignMerges.length > 0) {
  const n = changed.length - mine.length;
  console.log(
    `  (this branch merges ${foreignMerges[0].slice(0, 9)}, which ${BASE} does not hold: ${n} of the changed files came ` +
      `with it and wake tests of their own. \`npm run check:quick -- --base ${foreignMerges[0]}\` checks this branch's files only)`,
  );
}
if (driftDue) {
  // A stale base makes a green drift step a false green.
  let behind = 0;
  try {
    behind = Number(git("rev-list", "--count", `HEAD..${BASE}`));
  } catch {}
  if (behind > 0) {
    console.log(
      `  (${behind} commit${behind === 1 ? "" : "s"} behind ${BASE}: CI checks the merge with ${BASE}; ` +
        "`npm run sync:main` if drift is red there)",
    );
  }
}
if (cutNote) console.log(`  (${cutNote})`);
for (const note of guardNotes) console.log(`  ${note}`);
if (LIST) {
  for (const t of steps) for (const f of t.files ?? []) console.log(`      ${f}`);
  for (const note of unrunNotes) console.log(`\n${note}`);
  process.exit(0);
}

// ---- 4. run ----------------------------------------------------------------------------------
const started = Date.now();
const failed = [];
const slowDir = mkdtempSync(join(tmpdir(), "check-quick-slow-"));
const slowOut = join(slowDir, "slow.json");
const slow = [];
for (const s of steps) {
  const t0 = Date.now();
  console.log(`\n▶ ${s.name}`);
  let started = true;
  const onFailedStart = () => {
    started = false;
  };
  const env = s.slowTests ? { ...s.env, SLOW_TESTS_OUT: slowOut } : s.env;
  const status = await runStep(dist, { ...s, env, onFailedStart });
  // On Windows a shell comes up even when it then refuses the command, so a vitest step counts as started only once
  // its reporter says so (`<report>.started`).
  if (s.slowTests && status !== 0 && !existsSync(slowOut) && !existsSync(`${slowOut}.started`)) started = false;
  rmSync(`${slowOut}.started`, { force: true });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (status === 0) console.log(`✓ ${s.name} (${secs}s)`);
  else if (!started) {
    const why = s.slowTests
      ? "No test of it ran, so nothing is known about them. Its own message is above"
      : "Nothing of it ran. Its own message is above";
    failed.push({ name: s.name, status, why, started });
    console.error(`\n✗ ${s.name} did not start (${secs}s). ${why}; the steps after it still run`);
    rmSync(slowOut, { force: true });
    continue;
  } else {
    failed.push({ name: s.name, status, why: s.onFail });
    console.error(`\n✗ ${s.name} failed (${secs}s); the steps after it still run`);
  }
  if (!s.slowTests) continue;
  try {
    slow.push(...JSON.parse(readFileSync(slowOut, "utf8")).filter((r) => mine.includes(r.file)));
  } catch {
    // Said for a red run too: its slow tests were not checked either. A run that failed keeps its own exit code.
    failed.push({
      name: `slow tests of ${s.name}`,
      status: 1,
      why: "vitest left no report of its slow tests, so none was checked. It did not start or stopped before reporting",
    });
  }
  rmSync(slowOut, { force: true });
}
rmSync(slowDir, { recursive: true, force: true });
if (slow.length > 0)
  failed.push({ name: "tests too slow for their time limit", status: 1, why: slowTestsReport(slow) });
const took = `${((Date.now() - started) / 1000).toFixed(1)}s`;
for (const note of unrunNotes) console.log(`\n${note}`);
if (tableNote) console.log(`\n! ${tableNote}`);
if (unsizedNote) console.log(`\n! ${unsizedNote}`);
if (failed.length > 0) {
  const unstarted = failed.filter((f) => f.started === false).length;
  const counts = [
    ...(failed.length > unstarted ? [`${failed.length - unstarted} of ${steps.length} steps failed`] : []),
    ...(unstarted > 0 ? [`${unstarted} of ${steps.length} did not start`] : []),
  ];
  console.error(
    `\n✗ check:quick: ${counts.join(" and ")} in ${took}. Fix them before pushing; each one's own output is above.\n` +
      failed
        .map((f) => `  ✗ ${f.name}${f.started === false ? " did not start" : ""}${f.why ? `. ${f.why}` : ""}`)
        .join("\n"),
  );
  process.exit(failed[0].status);
}
console.log(
  `\n✓ check:quick passed in ${took}.` + `${cutNote ? ` Note: ${cutNote}.` : ""} Push; GitHub CI is the full gate.`,
);
if (digestReport !== undefined) console.error(`\n! ${digestReport}`);
