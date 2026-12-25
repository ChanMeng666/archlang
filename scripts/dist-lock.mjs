#!/usr/bin/env node
/**
 * One user of `dist/` at a time in a checkout. `docs:build` rebuilds `dist/` while `check:quick`'s
 * typechecks resolve the core through it, and `check:quick`'s drift step rewrites generated files under
 * `src/`, which makes `dist/` look stale to the docs build. Run together, each fails for no reason in the
 * change. So both take this lock, and the one that comes second stops at once and names the first.
 *
 *   node scripts/dist-lock.mjs <name> <npm script>...   hold the lock and run the npm scripts in order
 *
 * The lock is a file in this worktree's git directory, never in a commit. It appears whole (written aside,
 * then hard-linked into place, which fails when the lock exists) and holds the holder's name, process id
 * and start time. A lock whose process is gone, or that is older than `STALE_MS` (its id may have been
 * reused), is taken over. Outside a git checkout there is no lock and the scripts just run. `check:quick`
 * calls `holdDist` itself. Zero dependencies. Exit codes: the first failing script's, or 2 when the lock is held.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { linkSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** A lock older than this is stale whatever its process id says: no gate or docs build takes an hour. */
export const STALE_MS = 60 * 60 * 1000;

/** This worktree's lock file, or null outside a git checkout. */
export function lockPath(root) {
  try {
    const p = execFileSync("git", ["rev-parse", "--git-path", "archlang-dist.lock"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return resolve(root, p.trim());
  } catch {
    return null;
  }
}

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
};

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM"; // it exists, under another user
  }
};

/** The live holder a lock's text names, or null when the lock is stale or unreadable. */
export function liveHolder(text, now = Date.now()) {
  let h;
  try {
    h = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Number.isInteger(h?.pid) || h.pid <= 0 || !(now - h.since <= STALE_MS)) return null;
  return alive(h.pid) ? h : null;
}

/**
 * Take the lock at `file` for `name`: `{ release }`, or `{ held }` when a live process has it. The caller
 * must call `release`, which frees only its own lock; a killed holder's lock is stale by its process id.
 */
export function takeLock(file, name, now = Date.now()) {
  const mine = `${JSON.stringify({ name, pid: process.pid, since: now })}\n`;
  const aside = `${file}.${process.pid}`;
  for (let tries = 0; tries < 20; tries++) {
    writeFileSync(aside, mine);
    try {
      linkSync(aside, file);
      return {
        release: () => {
          if (read(file) === mine) unlinkSync(file);
        },
      };
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    } finally {
      unlinkSync(aside);
    }
    const seen = read(file);
    if (seen === null) continue;
    const held = liveHolder(seen, now);
    if (held !== null) return { held };
    // Move the stale lock aside and look again: another process may have replaced it since it was read.
    try {
      renameSync(file, aside);
    } catch (e) {
      if (e.code === "ENOENT") continue;
      throw e;
    }
    if (read(aside) !== seen) {
      try {
        linkSync(aside, file);
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
      }
    }
    unlinkSync(aside);
  }
  throw new Error(`cannot take or read the lock ${file}`);
}

/** What the second run prints: who holds `dist/`, since when, and what to do. */
export function heldMessage(name, held, file, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - held.since) / 60_000));
  return (
    `${name}: stopped before it ran anything. ${held.name} (process ${held.pid}, started ${mins} min ago) is using ` +
    `dist/ in this checkout, and the two break each other. Run ${name} again when ${held.name} has finished. ` +
    `If process ${held.pid} is something else, delete ${file}.`
  );
}

/** Hold `dist/` until this process exits. Returns the message to stop with when another run has it. */
export function holdDist(root, name) {
  const file = lockPath(root);
  if (file === null) return undefined;
  const got = takeLock(file, name);
  if (got.held) return heldMessage(name, got.held, file);
  process.on("exit", got.release);
  return undefined;
}

const SELF = fileURLToPath(import.meta.url);
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(SELF)) {
  const [name, ...scripts] = process.argv.slice(2);
  if (scripts.length === 0) {
    console.error("usage: node scripts/dist-lock.mjs <name> <npm script>...");
    process.exit(3);
  }
  const root = resolve(dirname(SELF), "..");
  const stop = holdDist(root, name);
  if (stop !== undefined) {
    console.error(stop);
    process.exit(2);
  }
  for (const s of scripts) {
    const r = spawnSync("npm", ["run", s], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
    if (r.status !== 0) process.exit(r.status ?? 1);
  }
}
