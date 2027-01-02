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
 * then hard-linked into place, which fails when the lock exists) and holds the holder's name, process id,
 * start time and the id of the command it runs now: a tool timeout can kill the holder alone, and the build it
 * started keeps writing `dist/`. Only that direct child is known; a build that outlives its `npm` is not seen.
 * So on Windows a killed holder leaves a build the lock does not know: the direct child is `cmd.exe`, which Node puts in
 * a job that dies with the holder, while what `cmd.exe` started leaves the job and runs on. Wait for it by hand there.
 * A lock whose processes are both gone, or that is older than `STALE_MS` (its id may have been
 * reused), is taken over. Outside a git checkout there is no lock and the scripts just run; where the lock cannot be
 * written (a read-only git directory, no hard links) they run with a warning. `check:quick`
 * calls `holdDist` itself. Zero dependencies. Exit codes: the first failing script's, or 2 when the lock is held.
 */
import { execFileSync, spawn } from "node:child_process";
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

/** What Windows answers to a rename while another process has the file open: usually for a moment. */
const TRANSIENT = new Set(["EPERM", "EBUSY", "EACCES"]);
const RENAME_TRIES = 20;
/** Between two tries, so 1.9 s in all. Blocks, as everything here does. */
const pauseBriefly = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);

/** Rename one of the lock's files, trying again while the refusal may pass. The last one is an error naming `lock`. */
function renameLock(from, to, lock, { rename, pause }) {
  for (let tries = 1; ; tries++) {
    try {
      rename(from, to);
      return;
    } catch (e) {
      if (!TRANSIENT.has(e.code)) throw e;
      if (tries === RENAME_TRIES)
        throw new Error(`cannot rename the lock ${lock} (${e.code}, ${tries} tries): another process may have it open`);
      pause();
    }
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

/** The live holder a lock's text names (`pid` the process still running, itself or its child), or null when stale or unreadable. */
export function liveHolder(text, now = Date.now()) {
  let h;
  try {
    h = JSON.parse(text);
  } catch {
    return null;
  }
  if (!(now - h?.since <= STALE_MS)) return null;
  const pid = [h.pid, h.child].find((p) => Number.isInteger(p) && p > 0 && alive(p));
  return pid === undefined ? null : { ...h, pid };
}

/**
 * Take the lock at `file` for `name`: `{ release, child }`, or `{ held }` when a live process has it. The caller
 * must call `release`, which frees only its own lock; a killed holder's lock is stale once its child is gone too.
 * `child(pid)` records the command it runs now. `rename` and `pause` are replaceable in a test.
 */
export function takeLock(file, name, now = Date.now(), { rename = renameSync, pause = pauseBriefly } = {}) {
  let mine = `${JSON.stringify({ name, pid: process.pid, since: now })}\n`;
  const aside = `${file}.${process.pid}`;
  for (let tries = 0; tries < 20; tries++) {
    writeFileSync(aside, mine);
    try {
      linkSync(aside, file);
      return {
        release: () => {
          if (read(file) === mine) unlinkSync(file);
        },
        child: (pid) => {
          if (read(file) !== mine) return;
          const next = `${JSON.stringify({ name, pid: process.pid, since: now, child: pid })}\n`;
          writeFileSync(aside, next);
          try {
            renameLock(aside, file, file, { rename, pause });
          } catch (e) {
            unlinkSync(aside);
            throw e;
          }
          mine = next;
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
      renameLock(file, aside, file, { rename, pause });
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

/**
 * Run a command to its end, `onPid` told its process id first. Resolves to its exit code (1 for a signal or a failed
 * start; `onFailedStart` is called for the latter).
 */
function runCommand(cmd, args, { onFailedStart, ...opts } = {}, onPid) {
  return new Promise((done) => {
    const failedStart = (e) => {
      console.error(`${cmd} did not start: ${e.message}`);
      onFailedStart?.();
      done(1);
    };
    let p;
    try {
      p = spawn(cmd, args, opts);
    } catch (e) {
      failedStart(e);
      return;
    }
    p.on("error", failedStart);
    p.on("close", (code) => done(code ?? 1));
    if (p.pid !== undefined) onPid(p.pid);
  });
}

/**
 * Hold `dist/` until this process exits: `{ stop }`, the message to stop with, when another run has it; else
 * `{ run }`, which runs one command and records it in the lock. A lock that cannot be written is a warning, never
 * a reason not to run.
 */
export function holdDist(root, name) {
  const warn = (e) =>
    console.warn(`${name}: no lock on dist/ (${e.message}); do not run docs:build and check:quick at the same time.`);
  const free = { run: (cmd, args, opts) => runCommand(cmd, args, opts, () => {}) };
  const file = lockPath(root);
  if (file === null) return free;
  let got;
  try {
    got = takeLock(file, name);
  } catch (e) {
    warn(e);
    return free;
  }
  if (got.held) return { stop: heldMessage(name, got.held, file) };
  const quietly = (f) => {
    try {
      f();
    } catch (e) {
      warn(e);
    }
  };
  process.on("exit", () => quietly(got.release));
  return { run: (cmd, args, opts) => runCommand(cmd, args, opts, (pid) => quietly(() => got.child(pid))) };
}

const SELF = fileURLToPath(import.meta.url);
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(SELF)) {
  const [name, ...scripts] = process.argv.slice(2);
  if (scripts.length === 0) {
    console.error("usage: node scripts/dist-lock.mjs <name> <npm script>...");
    process.exit(3);
  }
  const root = resolve(dirname(SELF), "..");
  const dist = holdDist(root, name);
  if (dist.stop !== undefined) {
    console.error(dist.stop);
    process.exit(2);
  }
  for (const s of scripts) {
    const status = await dist.run("npm", ["run", s], {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    if (status !== 0) process.exit(status);
  }
}
