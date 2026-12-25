#!/usr/bin/env node
/**
 * `npm run check:quick` — the local pre-push check. GitHub CI is the full gate (`npm run check`,
 * every platform, e2e, 3D); this script only catches the cheap mistakes before a CI round trip,
 * and it must stay cheap: it never grows into the full suite.
 *
 * It first refuses, in under a second and before anything runs, what used to cost a whole run: a tool that is
 * not the version `package-lock.json` pins (`wrongTools`), a new file `git add` has not seen (`unseenFiles`), and a `docs:build` already using `dist/` (`scripts/dist-lock.mjs`).
 * It also measures each changed page that has a size cap (`scripts/byte-caps.mjs`): one over it is refused, the
 * others are printed with what is left. An added line the nightly secret scan is likely to take for a key is named, with what
 * to do, and fails nothing (`scripts/digest-rows.mjs`). A `dist/` built from another `src/` is named before the typechecks that read it, and again when one fails.
 *
 * What it runs, all on the files this branch changed (against the merge base with origin/main,
 * plus uncommitted and untracked files), the cheap checks first:
 *   1. Biome on the changed files it can read.
 *   2. `check:drift`, unless every change is a test-folder file no generator reads or writes
 *      (`driftWanted`: gen:test-index and gen:surface scan test code, and gen:workspace-seams
 *      reads test/workspace-seams.allow.ts).
 *   3. tsc: `tsconfig.json` (src) or `tsconfig.dev.json` (src + test/eval/dataset/scripts/bench),
 *      whichever the changes need, and `typecheck` in each changed workspace. The last two resolve the
 *      core through `dist/`: without it the gate stops at once and says to run `npm run build` (it never
 *      builds by itself).
 *   4. The tests, in up to three vitest runs: the cheap whole-tree and text guards; the test files this branch
 *      itself changed, all of them whatever `--max` is; then the rest. When the branch merges another one that
 *      is not in the base (a train head), the files that branch brought are not its own, and the plan names the
 *      `--base` that leaves them out.
 *      What is picked: the changed test files, then the tests that import a changed file (or
 *      open a changed doc or data file by name; a `README.md` or `CHANGELOG.md` only by a path
 *      that resolves to it), nearest first by import distance, up to `--max` files (default 20).
 *      The cut is printed; CI runs the rest.
 *      When a change is under `examples/` or is a `docs/**\/*.md`, the directory-scanning guards for
 *      that folder come right after the changed test files and before the import-distance tests:
 *      a corpus digest or docs tripwire lists the folder and never names the file, so the import
 *      graph cannot reach it (five PRs went red that way on 2026-10-28). See `scanningGuards`.
 *      `--max` caps exactly that list: the branch's own changed test files, the directory-scanning
 *      guards and the import-distance tests, together and in that order. The five `ALWAYS_GUARDS`
 *      run for every change. The other extras run beyond `--max`, each group under its own budget:
 *      scanners a changed `src/`, `scripts/`, `eval/`, `test/`, `packages/` or `.claude/` file wakes (`treeGuards`;
 *      `TREE_MAX_FILES` at most: every one under 1 recorded second, then the others within 55), the tests named after a
 *      changed module (`namedTests`; at most 5 files and 50 recorded seconds), the tests the CLI manifest, a
 *      diagnostic text or lint rule, or a stair's reading wakes (`WAKE_RULES`; no cap), the text guards CI failed on in #848, each woken only by its own
 *      inputs (`textGuards`; no cap beyond the three files): `lint-fix-texts` by the error catalogue,
 *      `src/fix-producers.ts` or a `src/` module whose own text composes fix text (`composesFixText`), `opaque-literal-guard` by `.gitleaksignore`,
 *      a path it names, the IndexNow key or the catalogue, `docs-flags` by a page that test reads (deleted
 *      or renamed away too), both by a module they import; and, for a change under `src/`, the cheapest reachable tests
 *      that pin their output over the examples corpus (`corpusPins`; within `--pins` recorded seconds).
 *      All of it is in `scripts/gate-select.mjs`.
 *
 * It also refuses an unfinished merge (MERGE_HEAD or SQUASH_MSG) or missing required guards; every refusal is exit 2.
 *
 * Flags: `--base <ref>` (default origin/main), `--max <n>` (default 20), `--pins <secs>` (default 35),
 * `--fix` (let Biome write its fixes), `--no-drift`, `--no-tests`, `--digests` (last, also run the optional
 * `npm run digest:preview`: the 64-hex digest pins of the core's and the 3D package's tests, without vitest; snapshot laws
 * are not covered; minutes, not seconds; card TR12), `--list` (print the plan, run nothing). Without
 * `--digests`, a change under `src/` prints the line that names it. One child process at a time. Exit code
 * is the first failing step's. Every exit from the moment the script runs ends with `check:quick EXIT=<code>`
 * after all it printed, a thrown error's trace included (`EXIT=1`). A run killed by a signal (Ctrl+C, a
 * timeout) or one whose imports fail to load prints no such line: read that as a failed run.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { biomeSteps } from "./biome-steps.mjs";
import { capLine, capsOf } from "./byte-caps.mjs";
import { branchDigestRows, digestRowReport } from "./digest-rows.mjs";
import { distNote, distState } from "./dist-fresh.mjs";
import { holdDist } from "./dist-lock.mjs";
import { existsSync, writeSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  alwaysGuards,
  driftWanted,
  generatedArtifacts,
  linkedModules,
  missingBuild,
  PIN_SECS as DEFAULT_PIN_SECS,
  planTests,
  unseenFiles,
  wrongTools,
} from "./gate-select.mjs";
import { CODE, nearestTests as nearestTestsOf } from "./nearest-tests.mjs";
import { checkQuickWorkspaces } from "./workspaces.mjs";

// The last line of every run, written synchronously so it follows everything a step printed. A thrown error
// prints its trace first (Node's own report would come after the exit handlers).
process.on("uncaughtException", (e) => {
  writeSync(2, `${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  process.exit(1);
});
process.on("exit", (code) => writeSync(1, `check:quick EXIT=${code}\n`));

// fileURLToPath decodes %20 etc., so a checkout under a path with spaces resolves correctly.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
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

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
const lines = (s) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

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
const changed = [
  ...new Set([
    ...lines(git("diff", "--name-only", "--diff-filter=d", mergeBase)),
    ...lines(git("ls-files", "--others", "--exclude-standard")),
  ]),
]
  .map((f) => f.replace(/\\/g, "/"))
  .filter((f) => existsSync(join(ROOT, f)) && !f.startsWith(".claude/worktrees/"));
// The paths the branch deleted or renamed away (`--no-renames` splits a rename into a deletion and an
// addition): nothing can run or lint them, but a text guard that names one must still wake.
const gone = lines(git("diff", "--name-only", "--no-renames", "--diff-filter=D", mergeBase))
  .map((f) => f.replace(/\\/g, "/"))
  .filter((f) => !existsSync(join(ROOT, f)) && !f.startsWith(".claude/worktrees/"));

// The files this branch wrote itself. A merged-in branch that the base does not hold (a train head) brings files
// that count as changed too; its own tests are not this branch's and must not push those out of the plan.
const merges = lines(git("rev-list", "--first-parent", "--merges", "--parents", `${mergeBase}..HEAD`)).map((l) =>
  l.split(" "),
);
const foreignMerges = merges
  .map((ids) => ids[2])
  .filter((p) => spawnSync("git", ["merge-base", "--is-ancestor", p, BASE], { cwd: ROOT }).status !== 0);
const mine =
  foreignMerges.length === 0
    ? changed
    : (() => {
        const touched = new Set([
          ...lines(git("log", "--first-parent", "--no-merges", "--format=", "--name-only", `${mergeBase}..HEAD`)),
          // A merge's own files: those whose merged text differs from both sides, its conflict resolutions.
          ...merges.flatMap(([m]) => lines(git("diff-tree", "--cc", "--name-only", "--no-commit-id", "-r", m))),
          ...lines(git("diff", "--name-only", "HEAD")),
          ...lines(git("ls-files", "--others", "--exclude-standard")),
        ]);
        return changed.filter((f) => touched.has(f));
      })();

const files = lines(git("ls-files", "--cached", "--others", "--exclude-standard")).map((f) => f.replace(/\\/g, "/"));
try {
  alwaysGuards(files, ROOT);
} catch (e) {
  console.error(`check:quick: ${e.message}`);
  process.exit(2);
}

if (changed.length === 0 && gone.length === 0) {
  console.log(`check:quick: nothing changed against ${BASE}.`);
  process.exit(0);
}

// A page over its size cap fails CI minutes from now, and nothing below changes its size: say it first.
const caps = capsOf(ROOT, changed);
if (caps.length > 0) {
  console.log(`check:quick: size caps of the changed pages (scripts/byte-caps.mjs)`);
  for (const c of caps) console.log(`  - ${capLine(c)}`);
}
if (!LIST && caps.some((c) => c.left < 0)) {
  console.error(
    "\n✗ check:quick: over a size cap. Cut the page, or move the detail to one without a cap; a raise is the owner's.",
  );
  process.exit(2);
}

const LINTABLE = /\.(ts|tsx|mts|cts|js|mjs|cjs|json|jsonc|css)$/;

const WORKSPACES = checkQuickWorkspaces(ROOT); // package.json `workspaces`, scripts/workspaces.mjs
const DEV_ROOTS = /^(test|eval|dataset|scripts|bench)\//;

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

const artifacts = generatedArtifacts(ROOT);
const driftDue = !flag("--no-drift") && driftWanted([...changed, ...gone], artifacts);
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

const codeChanged = changed.filter((f) => CODE.test(f));
if (codeChanged.some((f) => DEV_ROOTS.test(f))) {
  steps.push({
    name: "tsc (src + test, eval, dataset, scripts, bench)",
    cmd: "npx",
    args: ["tsc", "-p", "tsconfig.dev.json", "--noEmit"],
    needsBuild: true,
  });
} else if (codeChanged.some((f) => f.startsWith("src/"))) {
  steps.push({ name: "tsc (src)", cmd: "npx", args: ["tsc", "--noEmit"] });
}
for (const ws of WORKSPACES) {
  if (codeChanged.some((f) => f.startsWith(`${ws}/`))) {
    steps.push({ name: `typecheck ${ws}`, cmd: "npm", args: ["-w", ws, "run", "typecheck"], needsBuild: true });
  }
}

let cutNote = "";
const guardNotes = [];
const EXTRA_LABELS = {
  alwaysGuards: "cheap whole-tree guards, run for every change",
  treeGuards: "source-tree scanners",
  namedTests: "tests named after a changed module",
  textGuards:
    "text guards woken by their own inputs (catalogue, fix-text modules, .gitleaksignore paths, docs-flags pages)",
  wakeRules: "tests this kind of change has failed in CI",
  corpusPins: `corpus pins reachable from src/ (within ${PIN_SECS}s of recorded time)`,
};
if (!flag("--no-tests")) {
  const related = nearestTestsOf(ROOT, changed);
  // `planTests` (`scripts/gate-select.mjs`): the capped list (the branch's own changed test files, the
  // directory-scanning guards, the nearest tests), then the extras the import graph ranks too far away.
  const { own, authored, woken, guards, guardPick, extras, picked, first, total } = planTests({
    ROOT,
    changed,
    mine,
    files,
    related,
    gone,
    max: MAX,
    pinSecs: PIN_SECS,
  });
  if (total > picked.length) {
    cutNote = `ran ${picked.length} of ${total} related tests; CI runs the rest`;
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
    if (list.length === 0) continue;
    steps.push({
      name: `vitest: ${what} (${list.length} files)`,
      cmd: "npx",
      args: ["vitest", "run", `--poolOptions.forks.maxForks=${FORKS}`, "--poolOptions.forks.minForks=1", ...list],
      // A quarter of every property's runs: the nearest-tests pass is a smoke, CI runs the full counts.
      env: { FC_SCALE: process.env.FC_SCALE ?? "0.25" },
    });
  }
}

// The 64-hex digest pins the corpus-pin budget leaves to CI (card TR12): optional, as it takes minutes.
const srcCodeChanged = changed.some((f) => f.startsWith("src/") && CODE.test(f));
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
  for (const t of steps.filter((s) => s.name.startsWith("vitest")))
    for (const f of t.args.filter((a) => a.endsWith(".test.ts"))) console.log(`      ${f}`);
  process.exit(0);
}

// ---- 4. run ----------------------------------------------------------------------------------
// What would fail minutes from now, or pass for the wrong reason, is refused before the first step.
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
  console.error(
    `\n✗ check:quick: ${wrong.map((t) => `${t.name} is ${t.installed ?? "not installed"}, package-lock.json pins ${t.locked}`).join("; ")}, ` +
      `so this run and CI would judge by different tools${wrong[0].at ? ` (read from ${wrong[0].at})` : ""}. ${fix}`,
  );
  process.exit(2);
}
const unseen = unseenFiles(lines(git("ls-files", "--others", "--exclude-standard")));
if (unseen.length > 0) {
  const them = unseen.length === 1 ? "it" : "them";
  console.error(
    `\n✗ check:quick: ${unseen.length} new file${unseen.length === 1 ? " is" : "s are"} not in git's index, so CI will not have ${them} ` +
      `and the generators cannot see ${them}. Run \`git add ${unseen.slice(0, 5).join(" ")}${unseen.length > 5 ? " …" : ""}\`` +
      `${driftDue ? ", then `npm run gen:all` and `git add` what it regenerates" : ""}. Delete or move a scratch file instead.`,
  );
  process.exit(2);
}
// A typecheck that resolves the core through `dist/` fails on every import without a build: say so, once.
const unbuilt = steps.find((s) => s.needsBuild);
const missing = unbuilt ? missingBuild(ROOT) : [];
if (missing.length > 0) {
  console.error(
    `\n✗ check:quick: no build (${missing[0]} is missing), so "${unbuilt.name}" cannot resolve the core; run \`npm run build\` first.`,
  );
  process.exit(2);
}
const behind = unbuilt ? distNote(distState(ROOT)) : undefined;
if (behind !== undefined) console.error(`\n! check:quick: ${behind}`);
const dist = holdDist(ROOT, "check:quick");
if (dist.stop !== undefined) {
  console.error(`\n✗ ${dist.stop}`);
  process.exit(2);
}
const started = Date.now();
for (const s of steps) {
  const t0 = Date.now();
  console.log(`\n▶ ${s.name}`);
  const status = await dist.run(s.cmd, s.args, {
    cwd: ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, ...s.env },
  });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (status !== 0) {
    const why = s.onFail ?? (s.needsBuild ? behind : undefined);
    console.error(`\n✗ check:quick: ${s.name} failed (${secs}s). Fix it before pushing.${why ? ` ${why}` : ""}`);
    process.exit(status);
  }
  console.log(`✓ ${s.name} (${secs}s)`);
}
console.log(
  `\n✓ check:quick passed in ${((Date.now() - started) / 1000).toFixed(1)}s.` +
    `${cutNote ? ` Note: ${cutNote}.` : ""} Push; GitHub CI is the full gate.`,
);
if (digestReport !== undefined) console.error(`\n! ${digestReport}`);
