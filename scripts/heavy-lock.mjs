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
 * 60 s. `release` deletes it only while `owner.txt` still names `<card>`, so an executor never frees a
 * lock another took over. A lock older than STALE_MS is reported stale; `release <card> --stale`
 * frees a stale lock whoever holds it, once a person or agent has checked that no heavy process runs.
 * Zero dependencies. Exit codes: 0 done, 1 held or refused, 3 bad usage.
 */
import { existsSync, mkdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** A lock older than this is stale (a heavy gate takes minutes, not tens of them). */
export const STALE_MS = 40 * 60 * 1000;
const RETRY_MS = 60 * 1000;

/** `{ card, since }` of the lock at `dir`, or null when it is free; `since` is null when unreadable. */
export function holder(dir) {
  let text;
  try {
    text = readFileSync(join(dir, "owner.txt"), "utf8").trim();
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    // A directory with no owner.txt is held (mid-acquire, or left by a killed process).
    return existsSync(dir) ? { card: "", since: null } : null;
  }
  const [card = "", at = ""] = text.split(/\s+/);
  const since = Number.isNaN(Date.parse(at)) ? null : new Date(at);
  return { card, since };
}

/** Whether `h` (from {@link holder}) is stale at `now`; an unreadable time counts as stale. */
export function isStale(h, now = new Date()) {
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

/**
 * Free the lock for `card`: only while `owner.txt` names `card`, or, with `stale`, when it is stale.
 * `{ ok: true }` (also when it was already free), or `{ ok: false, held }`.
 */
export function release(dir, card, { stale = false, now = new Date() } = {}) {
  const h = holder(dir);
  if (h === null) return { ok: true };
  if (h.card !== card && !(stale && isStale(h, now))) return { ok: false, held: h };
  rmSync(join(dir, "owner.txt"), { force: true });
  rmdirSync(dir);
  return { ok: true };
}

const describeHolder = (h, now = new Date()) =>
  h === null
    ? "free"
    : `held by ${h.card || "(no owner.txt)"} since ${h.since?.toISOString() ?? "(unknown)"}${isStale(h, now) ? " (stale)" : ""}`;

async function main(argv) {
  const [cmd, card, ...rest] = argv;
  const dir = process.env.ARCHLANG_HEAVY_LOCK;
  const usage = (msg) => {
    process.stderr.write(
      `heavy-lock: ${msg}\nusage: node scripts/heavy-lock.mjs acquire|release <card> [--wait|--stale] | status\n`,
    );
    return 3;
  };
  if (!dir) return usage("set ARCHLANG_HEAVY_LOCK to the lock directory");
  if (cmd === "status") {
    process.stdout.write(`${describeHolder(holder(dir))}\n`);
    return 0;
  }
  if ((cmd !== "acquire" && cmd !== "release") || !card || card.startsWith("-")) return usage("bad arguments");
  const flags = new Set(rest);
  if (cmd === "acquire") {
    for (;;) {
      const r = acquire(dir, card);
      if (r.ok) {
        process.stdout.write(`heavy-lock: acquired for ${card}\n`);
        return 0;
      }
      if (!flags.has("--wait")) {
        process.stderr.write(`heavy-lock: ${describeHolder(r.held)}\n`);
        return 1;
      }
      process.stderr.write(`heavy-lock: ${describeHolder(r.held)}; retrying in 60 s\n`);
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
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await main(process.argv.slice(2));
}
