#!/usr/bin/env node
/**
 * `node scripts/heavy-lock.mjs` — one heavy command at a time across the agents of one machine.
 *
 *   node scripts/heavy-lock.mjs acquire <card> [--wait]   take the lock (exit 1 while another holds it)
 *   node scripts/heavy-lock.mjs release <card> [--stale]  free it, only if it holds <card>'s line
 *   node scripts/heavy-lock.mjs status                    who holds it, since when, and whether stale
 *
 * The lock is a directory, `$ARCHLANG_HEAVY_LOCK` (the machine's notes name it; no default, so no
 * machine path lives in this public repository). `acquire` creates it with one `mkdir` (atomic: it
 * fails when the directory exists), then writes `<card> <UTC ISO time>` to `owner.txt` inside it, the
 * time AFTER acquiring, so a lock taken after a long wait does not look stale. `--wait` retries every
 * RETRY_MS (5 s: a check is one local directory read; also after a transient EPERM/EBUSY), and prints its
 * waiting line on the first wait, when the holder changes, and otherwise once a minute (`waitNotice`). `release` deletes it only while `owner.txt` still names
 * `<card>`, so an executor never frees a lock another took over. A lock older than STALE_MS is
 * reported stale, and a directory with no `owner.txt` (mid-acquire, or left by a killed process) is
 * stale once its mtime is GRACE_MS old. `release <card> --stale` frees a stale lock whoever holds it,
 * once a person or agent has checked that no heavy process runs: it renames the directory aside
 * (atomic), re-reads the owner line there, and puts the lock back if that line changed in between
 * (when the put-back fails too, it exits 2 and prints where the moved lock is). `<card>` is one
 * word; an unknown flag is bad usage. Zero dependencies. Exit codes: 0 done, 1 held or refused, 2 a
 * file-system error, 3 bad usage.
 */
import { mkdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** A lock older than this is stale (a heavy gate takes minutes, not tens of them). */
export const STALE_MS = 40 * 60 * 1000;
/** A lock directory without `owner.txt` is fresh for this long (an acquire between mkdir and write). */
export const GRACE_MS = 30 * 1000;
/** How often `acquire --wait` checks the lock again. */
export const RETRY_MS = 5 * 1000;
/** While the holder stays the same, `acquire --wait` repeats its waiting line at most this often. */
export const REPORT_MS = 60 * 1000;

/**
 * Whether `acquire --wait` prints its waiting line for `why` (the holder, or a transient error) at `nowMs`:
 * on the first wait, when `why` changes, and otherwise once `REPORT_MS` has passed since the last line.
 * `last` is the previous `{ why, at }` printed, or null; returns `{ print, last }`.
 */
export function waitNotice(last, why, nowMs) {
  if (last === null || last.why !== why || nowMs - last.at >= REPORT_MS)
    return { print: true, last: { why, at: nowMs } };
  return { print: false, last };
}
const TRANSIENT = new Set(["EPERM", "EBUSY", "EACCES"]);

/** The raw owner line at `dir`, `""` when the directory has no `owner.txt`, or null when it is free. */
function ownerLine(dir) {
  try {
    return readFileSync(join(dir, "owner.txt"), "utf8").trim();
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  try {
    statSync(dir);
    return "";
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}

/**
 * `{ card, since, line, mtime }` of the lock at `dir`, or null when it is free. `since` is null when
 * the time is unreadable; `card` is `""` and `mtime` the directory's when there is no `owner.txt`.
 */
export function holder(dir) {
  const line = ownerLine(dir);
  if (line === null) return null;
  if (line === "") {
    let mtime = null;
    try {
      mtime = statSync(dir).mtime;
    } catch {}
    return { card: "", since: null, line, mtime };
  }
  const [card = "", at = ""] = line.split(/\s+/);
  const since = Number.isNaN(Date.parse(at)) ? null : new Date(at);
  return { card, since, line, mtime: null };
}

/** Whether `h` (from {@link holder}) is stale at `now`; an unreadable time counts as stale. */
export function isStale(h, now = new Date()) {
  if (h.card === "") return h.mtime === null || now.getTime() - h.mtime.getTime() > GRACE_MS;
  return h.since === null || now.getTime() - h.since.getTime() > STALE_MS;
}

/** Take the lock for `card`: `{ ok: true }`, or `{ ok: false, held }` when another holds it. */
export function acquire(dir, card, now = () => new Date()) {
  try {
    mkdirSync(dir);
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    return { ok: false, held: holder(dir) };
  }
  writeFileSync(join(dir, "owner.txt"), `${card} ${now().toISOString()}\n`);
  return { ok: true };
}

/** Delete a lock directory: its `owner.txt`, then the (now empty) directory. */
function remove(dir) {
  rmSync(join(dir, "owner.txt"), { force: true });
  rmdirSync(dir);
}

/**
 * Free the lock for `card`: only while `owner.txt` names `card`, or, with `stale`, when it is stale.
 * `{ ok: true }` (also when it was already free), or `{ ok: false, held }`. Throws (code
 * `E_PUT_BACK`, naming the aside path) when a stale lock taken over in between cannot be put back.
 * `rename` is `fs.renameSync`, replaceable in a test.
 */
export function release(lockDir, card, { stale = false, now = new Date(), rename = renameSync } = {}) {
  // Resolved, so the aside path is a sibling even for `x/heavy.lock/` (a trailing slash).
  const dir = resolve(lockDir);
  const h = holder(dir);
  if (h === null) return { ok: true };
  if (h.card === card) {
    remove(dir);
    return { ok: true };
  }
  if (!(stale && isStale(h, now))) return { ok: false, held: h };
  // Another's stale lock: move it aside first, so a lock taken over in the meantime is not deleted.
  const aside = `${dir}.released-${process.pid}-${now.getTime()}`;
  try {
    rename(dir, aside);
  } catch (e) {
    if (e.code === "ENOENT") return { ok: true };
    throw e;
  }
  if (ownerLine(aside) !== h.line) {
    const moved = holder(aside);
    try {
      rename(aside, dir);
    } catch (e) {
      const err = new Error(
        `the lock changed hands while being released and could not be put back (${e.code}); it is at ${aside}`,
      );
      err.code = "E_PUT_BACK";
      err.aside = aside;
      throw err;
    }
    return { ok: false, held: moved };
  }
  remove(aside);
  return { ok: true };
}

const describeHolder = (h, now = new Date()) =>
  h === null
    ? "free"
    : `held by ${h.card || "(no owner.txt)"} since ${(h.since ?? h.mtime)?.toISOString() ?? "(unknown)"}${isStale(h, now) ? " (stale)" : ""}`;

async function main(argv) {
  const [cmd, card, ...rest] = argv;
  const dir = process.env.ARCHLANG_HEAVY_LOCK ? resolve(process.env.ARCHLANG_HEAVY_LOCK) : "";
  const usage = (msg) => {
    process.stderr.write(
      `heavy-lock: ${msg}\nusage: node scripts/heavy-lock.mjs acquire|release <card> [--wait|--stale] | status\n`,
    );
    return 3;
  };
  if (!dir) return usage("set ARCHLANG_HEAVY_LOCK to the lock directory");
  try {
    if (cmd === "status") {
      process.stdout.write(`${describeHolder(holder(dir))}\n`);
      return 0;
    }
    if ((cmd !== "acquire" && cmd !== "release") || !card || card.startsWith("-") || /\s/.test(card)) {
      return usage("bad arguments (the card is one word)");
    }
    const flags = new Set(rest);
    const known = cmd === "acquire" ? ["--wait"] : ["--stale"];
    const unknown = rest.filter((f) => !known.includes(f));
    if (unknown.length > 0) return usage(`unknown flag ${unknown.join(" ")}`);
    if (cmd === "acquire") {
      let last = null;
      for (;;) {
        let r;
        try {
          r = acquire(dir, card);
        } catch (e) {
          if (!flags.has("--wait") || !TRANSIENT.has(e.code)) throw e;
          r = { ok: false, held: null, error: e.code };
        }
        if (r.ok) {
          process.stdout.write(`heavy-lock: acquired for ${card}\n`);
          return 0;
        }
        const why = r.error ?? describeHolder(r.held);
        if (!flags.has("--wait")) {
          process.stderr.write(`heavy-lock: ${why}\n`);
          return 1;
        }
        const notice = waitNotice(last, why, Date.now());
        last = notice.last;
        if (notice.print) process.stderr.write(`heavy-lock: ${why}; checking every ${RETRY_MS / 1000} s\n`);
        await new Promise((done) => setTimeout(done, RETRY_MS));
      }
    }
    const r = release(dir, card, { stale: flags.has("--stale") });
    if (!r.ok) {
      process.stderr.write(`heavy-lock: not released, ${describeHolder(r.held)}\n`);
      return 1;
    }
    process.stdout.write(`heavy-lock: released by ${card}\n`);
    return 0;
  } catch (e) {
    process.stderr.write(`heavy-lock: ${e.code ?? "error"}: ${e.message}\n`);
    return 2;
  }
}

/** Whether this module is the script node was started with (both sides resolved: symlinks, junctions, case). */
function isMain() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

if (isMain()) process.exitCode = await main(process.argv.slice(2));
