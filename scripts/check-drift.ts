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
 * only valid while this process's modules match the files on disk, so once a generator writes bytes
 * that differ from what its artifacts held when the run began (drift, a dirty tree, or a new
 * `src/context-size.ts`), every later generator runs as its own `npm run`, exactly as before.
 */

import { execFileSync, execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GENERATORS } from "./generators.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = resolve(HERE, "..");

const ALL_ARTIFACTS = GENERATORS.flatMap((g) => g.artifacts);

const gitList = (args: readonly string[]): string[] =>
  execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 })
    .split("\0")
    .filter(Boolean);

/**
 * Which of `paths` are changed in the working tree or untracked (two `git` calls for the whole list). A
 * generator re-creates an artifact deleted from the repository as an UNTRACKED file, which `git diff`
 * cannot see, so that is checked separately; a staged, in-sync file stays clean (regenerating cannot clear
 * an index-vs-HEAD difference, so `git status` would be wrong here).
 */
function dirty(paths: readonly string[]): Set<string> {
  const spec = ["--", ...paths.map((p) => `:(literal)${p}`)];
  return new Set([
    ...gitList(["diff", "--name-only", "-z", ...spec]),
    ...gitList(["ls-files", "--others", "--exclude-standard", "-z", ...spec]),
  ]);
}

/** The bytes at each path, null when absent: whether a generator changed anything on disk. */
const snapshot = (paths: readonly string[]): Map<string, Buffer | null> =>
  new Map(paths.map((p) => [p, existsSync(resolve(ROOT, p)) ? readFileSync(resolve(ROOT, p)) : null]));

const sameBytes = (a: Buffer | null | undefined, b: Buffer | null | undefined): boolean =>
  a === null || b === null || a === undefined || b === undefined ? a === b : a.equals(b);

/** The module a `gen:*` script runs, when the script is exactly `tsx scripts/gen-<name>.ts`; else null. */
const inProcessModule = (command: string | undefined): string | null =>
  /^tsx (scripts\/gen-[\w-]+\.ts)$/.exec(command ?? "")?.[1] ?? null;

async function main(): Promise<void> {
  process.chdir(ROOT);
  if (dirty(ALL_ARTIFACTS).size > 0) {
    process.stderr.write(
      "warning: generated artifacts already have uncommitted changes in the working tree — " +
        "drift results below reflect that dirty state, not just this run.\n",
    );
  }

  const { scripts } = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };
  const before = snapshot(ALL_ARTIFACTS);
  let inProcess = true;
  const drifted: string[] = [];
  for (const { script, artifacts } of GENERATORS) {
    const file = inProcessModule(scripts[script]);
    if (inProcess && file !== null) {
      process.stdout.write(`\n> ${script}\n`);
      const mod = (await import(pathToFileURL(resolve(ROOT, file)).href)) as { main?: () => unknown };
      if (typeof mod.main !== "function") throw new Error(`${file} must export main() for check:drift`);
      await mod.main();
      const after = snapshot(artifacts);
      if (artifacts.some((p) => !sameBytes(before.get(p), after.get(p)))) inProcess = false;
    } else {
      execSync(`npm run ${script}`, { cwd: ROOT, stdio: "inherit" });
    }
    const changed = dirty(artifacts);
    for (const artifact of artifacts) {
      if (changed.has(artifact)) drifted.push(artifact);
    }
  }

  if (drifted.length > 0) {
    process.stderr.write("\n");
    for (const path of drifted) {
      process.stderr.write(
        `DRIFT: ${path} — regenerate with \`npm run gen:all\`; generated files must never be hand-edited\n`,
      );
    }
    process.exit(1);
  }

  process.stdout.write(`\n✓ all ${ALL_ARTIFACTS.length} generated artifacts are in sync with their sources\n`);
}

await main();
