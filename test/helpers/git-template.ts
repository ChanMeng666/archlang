/** Private copies of real Git repositories for tests that start from the same history. */

import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { afterAll } from "vitest";
import { mkTmp } from "./tmp.js";

/**
 * Build once per set of JSON fixture arguments, inside this suite. Copy into an empty directory.
 * Return only plain data from build, so mutable PR records can be copied too. Bind commands and
 * logs to the destination afterwards. The named clones each have just one remote, the sibling origin.
 * A clone's linked worktrees must lie inside the fixture; they are relocated with it.
 */
export function gitTemplate<A extends unknown[], T>(build: (dir: string, ...args: A) => T, ...clones: string[]) {
  const seeds = new Map<string, { dir: string; data: T }>();
  const dirs: string[] = [];
  afterAll(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  return (dest: string, ...args: A): T => {
    const key = JSON.stringify(args);
    let seed = seeds.get(key);
    if (!seed) {
      const dir = mkTmp("arch-git-");
      dirs.push(dir); // Clean up failed builds too, but cache only complete fixtures.
      seed = { dir, data: build(dir, ...args) };
      seeds.set(key, seed);
    }
    cpSync(seed.dir, dest, { recursive: true });
    for (const name of clones) {
      // A relative URL would resolve from a different directory in a linked worktree.
      const path = join(dest, name, ".git", "config");
      const config = readFileSync(path, "utf8");
      const url = JSON.stringify(join(dest, "origin").split(sep).join("/"));
      const local = config.replace(/^[ \t]*url = .+$/m, () => `\turl = ${url}`);
      if (local === config) throw new Error(`Cannot relocate origin in ${path}`);
      writeFileSync(path, local);
      relocateWorktrees(seed.dir, dest, join(dest, name, ".git", "worktrees"));
    }
    return structuredClone(seed.data);
  };
}

/** A linked worktree and its repository name each other by absolute path: point the copies at each other. */
function relocateWorktrees(from: string, dest: string, dir: string) {
  if (!existsSync(dir)) return;
  const slashed = (p: string) => p.split(sep).join("/");
  // git writes the real, long path, and the temp directory can be a Windows short name or a macOS symlink.
  const real = realpathSync.native(dest);
  for (const name of readdirSync(dir)) {
    const admin = join(real, relative(dest, dir), name);
    const old = readFileSync(join(admin, "gitdir"), "utf8").trim();
    // For the same reason, find the fixture in it by its own name.
    const inside = slashed(old).split(`/${basename(from)}/`)[1];
    if (inside === undefined) throw new Error(`The worktree ${old} is outside the fixture ${from}`);
    const link = join(real, inside);
    writeFileSync(join(admin, "gitdir"), `${slashed(link)}\n`);
    // Git for Windows hides the `.git` file it writes, and a hidden file cannot be opened to be overwritten.
    rmSync(link);
    writeFileSync(link, `gitdir: ${slashed(admin)}\n`);
  }
}

export const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** What a full ref name points at: its loose file, without a process, or else git's answer. */
export function readRef(repo: string, ref: string) {
  const file = join(repo, ".git", ref);
  return existsSync(file) ? readFileSync(file, "utf8").trim() : git(repo, "rev-parse", "--verify", ref);
}

/** Point a ref of a throwaway repository at a commit it holds, without a process. */
export function writeRef(repo: string, ref: string, sha: string) {
  write(join(repo, ".git"), { [ref]: `${sha}\n` });
}

type Files = Record<string, string>;

export function write(cwd: string, files: Files) {
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, p)), { recursive: true });
    writeFileSync(join(cwd, p), text);
  }
}

export function commit(cwd: string, files: Files, message: string) {
  write(cwd, files);
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
}

export function configure(dir: string, user: string) {
  appendFileSync(
    join(dir, ".git", "config"),
    `[core]
  autocrlf = false
  hooksPath = .git/no-hooks
[user]
  name = ${user}
  email = ${user}@example.invalid
[commit]
  gpgsign = false
[gc]
  auto = 0
[maintenance]
  auto = false
[receive]
  autogc = false
`,
  );
}

/** A committed origin on main and a local clone. Return the Git starts for the setup guard. */
export function makePair(root: string, base: Files, user: string, branch?: string) {
  const origin = join(root, "origin");
  const work = join(root, "work");
  let starts = 0;
  const run = (cwd: string, ...args: string[]) => {
    starts++;
    git(cwd, ...args);
  };
  mkdirSync(origin);
  run(origin, "init", "-q", "--template=", "-b", "main");
  configure(origin, user);
  write(origin, base);
  run(origin, "add", "-A");
  run(origin, "commit", "-q", "-m", "base");
  // Set this before checkout, even on a host with core.autocrlf=true.
  run(root, "clone", "-q", "--template=", "-c", "core.autocrlf=false", origin, work);
  configure(work, user);
  if (branch) run(work, "checkout", "-q", "-b", branch);
  return starts;
}
