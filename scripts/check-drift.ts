/**
 * Drift gate for every generated artifact. Runs each `gen:*` generator, then `git diff`s its
 * outputs; any change means a generated file was hand-edited (or its source changed without
 * regenerating). Run with `npm run check:drift` (CI and `check:quick` both run it).
 *
 * Generators run in the order the table declares them (`scripts/generators.ts`) — `gen:spec` MUST
 * precede `gen:llms` because `llms-full.txt` is built from `spec.llm.md`, and `gen:llms` MUST precede
 * `gen:cli` because the CLI reference states the bundle size `gen:llms` measures.
 *
 * One process: a generator whose `package.json` script is exactly `tsx scripts/gen-<name>.ts` is
 * imported here and its exported `main()` called, sharing one module cache, instead of paying an
 * `npm run` and a `tsx` start per generator. Any other script runs as `npm run <script>`, as before
 * (`gen:mcp-capabilities`, which resolves the core through its own tsconfig `paths`). In-process is
 * only valid while this process's modules match the files on disk, so after EVERY generator, child or
 * in-process, its artifacts' bytes are compared with what they held when the run began; once one
 * differs (drift, a dirty tree, or a new `src/context-size.ts`), every later generator runs as its own
 * `npm run`, so a red or dirty run regenerates exactly as before. The verdict (`DRIFT:` lines, the
 * last line, the exit code) is unchanged; the output differs only by a `> gen:<name>` line where
 * `npm run` printed its banner. `test/check-drift.test.ts` pins the switch with injected generators.
 */

import { execFileSync, execSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDirectRun } from "./direct-run.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

/**
 * Require an exact entry in the index as well as a clean working copy. A pathspec can match a
 * directory's children or a differently cased name. An untracked output is missing from the index
 * even if ignored. A staged, in-sync file stays clean (compare to the index, never HEAD).
 */
function dirty(root: string, paths: readonly string[]): Set<string> {
  const git = (args: readonly string[]): string[] =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 })
      .split("\0")
      .filter(Boolean);
  const spec = ["--", ...paths.map((p) => `:(literal)${p}`)];
  const tracked = new Set(git(["ls-files", "--cached", "-z", ...spec]));
  const changed = new Set(git(["diff", "--name-only", "-z", ...spec]));
  for (const p of paths) if (!tracked.has(p)) changed.add(p);
  return changed;
}

/** A missing or non-regular output may be repaired by its generator. Check again after it runs. */
const snapshot = (root: string, paths: readonly string[]): Map<string, Buffer | null> =>
  new Map(
    paths.map((p) => {
      const file = resolve(root, p);
      return [p, lstatSync(file, { throwIfNoEntry: false })?.isFile() ? readFileSync(file) : null];
    }),
  );

const sameBytes = (a: Buffer | null | undefined, b: Buffer | null | undefined): boolean =>
  a === null || b === null || a === undefined || b === undefined ? a === b : a.equals(b);

/** The module a `gen:*` script runs, when the script is exactly `tsx scripts/gen-<name>.ts`; else null. */
export const inProcessModule = (command: string | undefined): string | null =>
  /^tsx (scripts\/gen-[\w-]+\.ts)$/.exec(command ?? "")?.[1] ?? null;

export interface DriftRun {
  /** The repository root: `git` runs and artifact paths resolve here. */
  root: string;
  generators: readonly { script: string; artifacts: readonly string[] }[];
  /** `package.json` `scripts`, which say what each `gen:*` runs. */
  scripts: Record<string, string>;
  /** Loads an in-process generator's module (default: a dynamic import of `root/<file>`). */
  load?: (file: string) => Promise<{ main?: () => unknown }>;
  /** Runs a generator as its own process (default: `npm run <script>` in `root`). */
  runChild?: (script: string) => void;
  write?: (text: string) => void;
}

/** Run every generator in order; returns the drifted artifacts and how each generator ran. */
export async function regenerate(run: DriftRun): Promise<{ drifted: string[]; inProcess: string[]; child: string[] }> {
  const {
    root,
    generators,
    scripts,
    load = (file) => import(pathToFileURL(resolve(root, file)).href),
    runChild = (script) => execSync(`npm run ${script}`, { cwd: root, stdio: "inherit" }),
    write = (text) => process.stdout.write(text),
  } = run;
  const before = snapshot(
    root,
    generators.flatMap((g) => g.artifacts),
  );
  let shared = true;
  const drifted: string[] = [];
  const inProcess: string[] = [];
  const child: string[] = [];
  for (const { script, artifacts } of generators) {
    const file = inProcessModule(scripts[script]);
    if (shared && file !== null) {
      write(`\n> ${script}\n`);
      const mod = await load(file);
      if (typeof mod.main !== "function") throw new Error(`${file} must export main() for check:drift`);
      await mod.main();
      inProcess.push(script);
    } else {
      runChild(script);
      child.push(script);
    }
    const after = snapshot(root, artifacts);
    if (artifacts.some((p) => !sameBytes(before.get(p), after.get(p)))) shared = false;
    const changed = dirty(root, artifacts);
    for (const artifact of artifacts) {
      if (after.get(artifact) === null || changed.has(artifact)) drifted.push(artifact);
    }
  }
  return { drifted, inProcess, child };
}

async function main(): Promise<void> {
  process.chdir(ROOT);
  // Imported here, not at the top: the table imports generator modules, which a test of `regenerate` never needs.
  const { GENERATORS } = await import("./generators.js");
  const all = GENERATORS.flatMap((g) => g.artifacts);
  if (dirty(ROOT, all).size > 0) {
    process.stderr.write(
      "warning: generated artifacts already have uncommitted changes in the working tree — " +
        "drift results below reflect that dirty state, not just this run.\n",
    );
  }
  const { scripts } = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };
  const { drifted } = await regenerate({ root: ROOT, generators: GENERATORS, scripts });

  if (drifted.length > 0) {
    process.stderr.write("\n");
    for (const path of drifted) {
      process.stderr.write(
        `DRIFT: ${path} — regenerate with \`npm run gen:all\`; generated files must never be hand-edited\n`,
      );
    }
    process.exit(1);
  }

  process.stdout.write(`\n✓ all ${all.length} generated artifacts are in sync with their sources\n`);
}

if (isDirectRun(import.meta.url)) await main();
