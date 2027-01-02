/** scripts/dist-lock.mjs: `docs:build` and `check:quick` never use `dist/` at the same time; the second names the first. */

import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { heldMessage, holdDist, liveHolder, STALE_MS, takeLock } from "../scripts/dist-lock.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
let dir: string;
let lock: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "dist-lock-"));
  lock = join(dir, "dist.lock");
});
/** Each wrapper a test started, with its end. */
let started: Promise<unknown>[] = [];
const track = (p: ChildProcess) => {
  const end = new Promise((r) => p.on("close", r));
  started.push(end);
  return end;
};
const running = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
// Also after a failed assertion: let `slow.cjs` end and wait for it, since Windows cannot delete a running process's folder.
afterEach(async () => {
  writeFileSync(join(dir, "go"), "");
  await Promise.all(started);
  started = [];
  const up = join(dir, "up");
  const slow = existsSync(up) ? Number(readFileSync(up, "utf8")) : 0;
  while (slow > 0 && running(slow)) await new Promise((r) => setTimeout(r, 20));
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}, 30_000);

/** The id of a process that has exited. */
const deadPid = () => spawnSync(process.execPath, ["-e", ""]).pid;
const NOW = 10 * STALE_MS;
const holder = (pid: number, since = NOW) => JSON.stringify({ name: "docs:build", pid, since });

describe("scripts/dist-lock.mjs", () => {
  it("the second taker gets the first one's name, id and start; a release frees it and leaves nothing behind", () => {
    const a = takeLock(lock, "docs:build", 1000);
    expect(takeLock(lock, "check:quick", 2000).held).toMatchObject({
      name: "docs:build",
      pid: process.pid,
      since: 1000,
    });
    a.release();
    expect(readdirSync(dir)).toEqual([]);
    expect(takeLock(lock, "check:quick").held).toBeUndefined();
  });

  it("takes over a lock whose process is gone, one past the age limit, and an unreadable one", () => {
    for (const text of [holder(deadPid()), holder(process.pid, NOW - STALE_MS - 1), "not json", ""]) {
      writeFileSync(lock, text);
      const got = takeLock(lock, "check:quick", NOW);
      expect(got.held, text).toBeUndefined();
      expect(JSON.parse(readFileSync(lock, "utf8")).name).toBe("check:quick");
      got.release();
    }
    expect(liveHolder(holder(process.pid, NOW - STALE_MS), NOW), "at the limit it still holds").not.toBeNull();
  });

  it("a killed holder's lock lives on while the command it started runs, and names that process", () => {
    const a = takeLock(lock, "docs:build", NOW);
    a.child(process.pid);
    const text = JSON.parse(readFileSync(lock, "utf8"));
    expect(text).toMatchObject({ name: "docs:build", child: process.pid });
    const killed = deadPid();
    expect(liveHolder(JSON.stringify({ ...text, pid: killed }), NOW)).toMatchObject({ pid: process.pid });
    expect(liveHolder(JSON.stringify({ ...text, pid: killed, child: killed }), NOW)).toBeNull();
    a.release();
    expect(readdirSync(dir)).toEqual([]);
  });

  // Windows refuses a rename while another process (a virus scanner, a reader) has the file open (TR65).
  describe("a rename that is refused", () => {
    const refused = (code: string, file: string) =>
      Object.assign(new Error(`${code}: operation not permitted, rename '${file}'`), { code });
    /** A rename that fails `times` times with `code`, and a pause that only counts. */
    const disk = (code: string, times: number) => {
      const seen = { renames: 0, pauses: 0 };
      const rename = (from: string, to: string) => {
        if (++seen.renames <= times) throw refused(code, from);
        renameSync(from, to);
      };
      return { seen, io: { rename, pause: () => seen.pauses++ } };
    };

    it.each(["EPERM", "EBUSY", "EACCES"])("is tried again after a short %s, for a stale lock and the child", (code) => {
      writeFileSync(lock, "not json");
      const stale = disk(code, 3);
      const got = takeLock(lock, "check:quick", NOW, stale.io);
      expect(got.held).toBeUndefined();
      expect(stale.seen).toEqual({ renames: 4, pauses: 3 });
      got.release();

      const child = disk(code, 3);
      const a = takeLock(lock, "docs:build", NOW, child.io);
      a.child(process.pid);
      expect(JSON.parse(readFileSync(lock, "utf8")).child).toBe(process.pid);
      expect(child.seen).toEqual({ renames: 4, pauses: 3 });
      a.release();
      expect(readdirSync(dir)).toEqual([]);
    });

    it("is an error that names the lock when it never ends, and the lock stays as it was", () => {
      const text = "not json";
      writeFileSync(lock, text);
      const stale = disk("EPERM", Number.POSITIVE_INFINITY);
      expect(() => takeLock(lock, "check:quick", NOW, stale.io)).toThrow(`cannot rename the lock ${lock} (EPERM`);
      expect(stale.seen.pauses).toBe(stale.seen.renames - 1);
      expect(stale.seen.pauses).toBeGreaterThan(0);
      expect(readFileSync(lock, "utf8")).toBe(text);
      rmSync(lock);

      const a = takeLock(lock, "docs:build", NOW, disk("EPERM", Number.POSITIVE_INFINITY).io);
      expect(() => a.child(process.pid)).toThrow(`cannot rename the lock ${lock} (EPERM`);
      a.release();
      expect(readdirSync(dir), "no file left beside it").toEqual([]);
    });

    it("is not tried again for any other error", () => {
      writeFileSync(lock, "not json");
      const d = disk("EXDEV", Number.POSITIVE_INFINITY);
      expect(() => takeLock(lock, "check:quick", NOW, d.io)).toThrow("EXDEV");
      expect(d.seen).toEqual({ renames: 1, pauses: 0 });
    });
  });

  it("a lock that cannot be written is a warning, and the command still runs", async () => {
    spawnSync("git", ["init", "-q"], { cwd: dir });
    // Stands where the lock is written aside, so the write fails (a read-only folder does not stop root).
    mkdirSync(join(dir, ".git", `archlang-dist.lock.${process.pid}`));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const dist = holdDist(dir, "docs:build");
      expect(dist.stop).toBeUndefined();
      expect(warn.mock.calls.join()).toContain("docs:build: no lock on dist/");
      expect(await dist.run(process.execPath, ["-e", "process.exit(5)"], { stdio: "ignore" })).toBe(5);
    } finally {
      warn.mockRestore();
    }
  });

  it("a release never frees a lock another run has taken over", () => {
    const a = takeLock(lock, "docs:build");
    writeFileSync(lock, holder(process.pid));
    a.release();
    expect(existsSync(lock)).toBe(true);
  });

  it("says who holds it, for how long, and what to do", () => {
    const text = heldMessage("check:quick", { name: "docs:build", pid: 42, since: 0 }, "/x/lock", 180_000);
    expect(text).toContain("docs:build (process 42, started 3 min ago)");
    expect(text).toContain("Run check:quick again when docs:build has finished");
    expect(text).toContain("/x/lock");
  });

  it("both docs builds go through it, and the site build itself does not", () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(scripts["docs:build"]).toBe("node scripts/dist-lock.mjs docs:build build docs:build:site");
    expect(scripts["docs:build:only"]).toBe("node scripts/dist-lock.mjs docs:build:only docs:build:site");
    expect(scripts["docs:build:site"]).toBe("npm -w docs-site run build");
  });

  it("as a command: runs the scripts in order, stops at the first failure with its code, and frees the lock", async () => {
    const git = (...a: string[]) => spawnSync("git", a, { cwd: dir });
    git("init", "-q");
    mkdirSync(join(dir, "scripts"));
    const cmd = join(dir, "scripts", "dist-lock.mjs");
    writeFileSync(cmd, readFileSync(join(ROOT, "scripts", "dist-lock.mjs")));
    const log = join(dir, "log");
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({
        scripts: { a: "echo a>>log", bad: 'node -e "process.exit(7)"', b: "echo b>>log", slow: "node slow.cjs" },
      }),
    );
    // Writes its process id once it runs, then waits for the file `go`.
    writeFileSync(
      join(dir, "slow.cjs"),
      'const fs = require("fs"); fs.writeFileSync("up.tmp", String(process.pid)); fs.renameSync("up.tmp", "up"); const t = setInterval(() => fs.existsSync("go") && clearInterval(t), 20);',
    );
    const run = (...a: string[]) => spawnSync(process.execPath, [cmd, ...a], { cwd: dir, encoding: "utf8" });
    expect(run("one", "a", "bad", "b").status).toBe(7);
    expect(readFileSync(log, "utf8").trim()).toBe("a");
    expect(run("one", "a", "b").status).toBe(0);
    expect(run("one").status).toBe(3);

    const first = spawn(process.execPath, [cmd, "docs:build", "slow"], { cwd: dir, stdio: "ignore" });
    const done = track(first);
    while (!existsSync(join(dir, "up"))) await new Promise((r) => setTimeout(r, 20));
    const second = run("two", "a");
    expect(second.status).toBe(2);
    expect(second.stderr).toContain(`docs:build (process ${first.pid}`);
    writeFileSync(join(dir, "go"), "");
    expect(await done).toBe(0);
    expect(run("two", "a").status).toBe(0);

    // A tool timeout kills the wrapper alone: the build goes on, and the lock with it. Not on Windows, where the
    // recorded child (`cmd.exe`) dies with the wrapper and only the build below it goes on (the script's header).
    if (process.platform === "win32") return;
    for (const f of ["go", "up"]) rmSync(join(dir, f));
    const killed = spawn(process.execPath, [cmd, "docs:build", "slow"], { cwd: dir, stdio: "ignore" });
    const gone = track(killed);
    while (!existsSync(join(dir, "up"))) await new Promise((r) => setTimeout(r, 20));
    const { child } = JSON.parse(readFileSync(join(dir, ".git", "archlang-dist.lock"), "utf8"));
    killed.kill("SIGKILL");
    await gone;
    const third = run("two", "a");
    expect(third.status).toBe(2);
    expect(third.stderr).toContain(`docs:build (process ${child}`);
    writeFileSync(join(dir, "go"), "");
    while (run("two", "a").status === 2) await new Promise((r) => setTimeout(r, 50));
    expect(run("two", "a").status).toBe(0);
  }, 60_000);
});
