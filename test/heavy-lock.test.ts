/** scripts/heavy-lock.mjs: one heavy command at a time; only the holder (or a stale-lock release) frees it. */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as lock from "../scripts/heavy-lock.mjs";

const SCRIPT = join(__dirname, "..", "scripts", "heavy-lock.mjs");
const T0 = new Date("2030-01-01T00:00:00.000Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

let scratch = "";
let dir = "";
beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "heavy-lock-"));
  dir = join(scratch, "heavy.lock");
});
afterEach(() => rmSync(scratch, { recursive: true, force: true }));

describe("scripts/heavy-lock.mjs", () => {
  it("acquire takes a free lock and writes `<card> <UTC>` to owner.txt", () => {
    expect(lock.acquire(dir, "CG39", () => T0)).toEqual({ ok: true });
    expect(readFileSync(join(dir, "owner.txt"), "utf8")).toBe("CG39 2030-01-01T00:00:00.000Z\n");
    expect(lock.holder(dir)).toMatchObject({ card: "CG39", since: T0 });
  });

  it("a second acquire is refused and names the holder", () => {
    lock.acquire(dir, "A", () => T0);
    expect(lock.acquire(dir, "B", () => T0)).toMatchObject({ ok: false, held: { card: "A", since: T0 } });
  });

  it("release frees only the holder's lock", () => {
    lock.acquire(dir, "A", () => T0);
    expect(lock.release(dir, "B", { now: at(60_000) })).toMatchObject({ ok: false, held: { card: "A", since: T0 } });
    expect(existsSync(dir)).toBe(true);
    expect(lock.release(dir, "A")).toEqual({ ok: true });
    expect(existsSync(dir)).toBe(false);
    expect(lock.release(dir, "A"), "already free").toEqual({ ok: true });
  });

  it("--stale frees another's lock only once it is stale", () => {
    lock.acquire(dir, "A", () => T0);
    expect(lock.release(dir, "B", { stale: true, now: at(lock.STALE_MS) }).ok).toBe(false);
    expect(lock.release(dir, "B", { stale: true, now: at(lock.STALE_MS + 1) }).ok).toBe(true);
    expect(existsSync(dir)).toBe(false);
    expect(existsSync(`${dir}.released-${process.pid}-${at(lock.STALE_MS + 1).getTime()}`), "the aside copy").toBe(
      false,
    );
  });

  it("--stale works on a lock path with a trailing slash (the aside copy is a sibling)", () => {
    lock.acquire(dir, "A", () => T0);
    expect(lock.release(`${dir}/`, "B", { stale: true, now: at(lock.STALE_MS + 1) }).ok).toBe(true);
    expect(existsSync(dir)).toBe(false);
  });

  it("a lock that changed hands during --stale and cannot be put back throws E_PUT_BACK naming the aside path", () => {
    lock.acquire(dir, "A", () => T0);
    let calls = 0;
    const rename = (from: string, to: string) => {
      calls++;
      renameSync(from, to);
      if (calls === 1) {
        // Between the read and the move, A's lock was replaced by C's, and D took the path again.
        writeFileSync(join(to, "owner.txt"), `C ${T0.toISOString()}\n`);
        lock.acquire(dir, "D", () => T0);
      }
    };
    let thrown: { code?: string; aside?: string; message?: string } = {};
    try {
      lock.release(dir, "B", { stale: true, now: at(lock.STALE_MS + 1), rename });
    } catch (e) {
      thrown = e as typeof thrown;
    }
    expect(thrown.code).toBe("E_PUT_BACK");
    expect(thrown.message).toContain(thrown.aside);
    expect(readFileSync(join(thrown.aside as string, "owner.txt"), "utf8")).toMatch(/^C /);
    expect(lock.holder(dir)).toMatchObject({ card: "D" });
  });

  it("a lock directory without owner.txt is held, fresh for the grace, then stale", () => {
    mkdirSync(dir);
    const h = lock.holder(dir);
    const mtime = statSync(dir).mtime;
    expect(h).toMatchObject({ card: "", since: null });
    expect(lock.isStale(h, new Date(mtime.getTime() + lock.GRACE_MS))).toBe(false);
    expect(lock.isStale(h, new Date(mtime.getTime() + lock.GRACE_MS + 1))).toBe(true);
    expect(lock.acquire(dir, "A").ok).toBe(false);
    expect(lock.release(dir, "B", { stale: true, now: new Date(mtime.getTime() + lock.GRACE_MS) }).ok).toBe(false);
    expect(lock.release(dir, "B", { stale: true, now: new Date(mtime.getTime() + lock.GRACE_MS + 1) }).ok).toBe(true);
    expect(existsSync(dir)).toBe(false);
  });

  it("acquire --wait checks again every 5 s, far inside the grace and stale windows", () => {
    expect(lock.RETRY_MS).toBe(5_000);
    expect(lock.RETRY_MS).toBeLessThan(lock.GRACE_MS);
  });

  it("acquire --wait prints on the first wait, on a new holder, and else once a minute", () => {
    // An hour behind one holder at 5 s a check: 720 checks, 60 lines, not 720.
    let last: unknown = null;
    let lines = 0;
    for (let t = 0; t < 3_600_000; t += lock.RETRY_MS) {
      const n = lock.waitNotice(last, "held by A since x", t);
      last = n.last;
      if (n.print) lines++;
    }
    expect(lines).toBe(3_600_000 / lock.REPORT_MS);
    const first = lock.waitNotice(null, "held by A", 0);
    expect(first.print).toBe(true);
    expect(lock.waitNotice(first.last, "held by A", lock.RETRY_MS).print).toBe(false);
    expect(lock.waitNotice(first.last, "held by B", lock.RETRY_MS).print, "a new holder").toBe(true);
    expect(lock.waitNotice(first.last, "held by A", lock.REPORT_MS).print, "a minute on").toBe(true);
  });

  it("an unparsable time is stale", () => {
    mkdirSync(dir);
    writeFileSync(join(dir, "owner.txt"), "A yesterday\n");
    const h = lock.holder(dir);
    expect(h).toMatchObject({ card: "A", since: null });
    expect(h && lock.isStale(h, T0)).toBe(true);
  });

  it("the CLI exits 0 / 1 / 3 and needs ARCHLANG_HEAVY_LOCK", () => {
    const run = (args: string[], env: Record<string, string> = { ARCHLANG_HEAVY_LOCK: dir }) => {
      try {
        execFileSync(process.execPath, [SCRIPT, ...args], { env: { ...process.env, ...env }, stdio: "pipe" });
        return 0;
      } catch (e) {
        return (e as { status: number }).status;
      }
    };
    expect(run(["acquire", "A"], { ARCHLANG_HEAVY_LOCK: "" })).toBe(3);
    expect(run(["acquire"])).toBe(3);
    expect(run(["acquire", "two words"]), "a card is one word").toBe(3);
    expect(run(["acquire", "A", "--stale"]), "an unknown flag").toBe(3);
    expect(run(["release", "A", "--force"]), "an unknown flag").toBe(3);
    writeFileSync(join(scratch, "file"), "");
    expect(run(["acquire", "A"], { ARCHLANG_HEAVY_LOCK: join(scratch, "file", "lock") }), "fs error").toBe(2);
    expect(run(["acquire", "A"])).toBe(0);
    expect(run(["acquire", "B"])).toBe(1);
    expect(run(["release", "B"])).toBe(1);
    expect(run(["status"])).toBe(0);
    expect(run(["release", "A"])).toBe(0);
    expect(existsSync(dir)).toBe(false);
  });
});
