/** The quick gate splits Vitest commands without losing a file or a failure. */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { expect, it, vi } from "vitest";
// @ts-expect-error — plain Node script.
import { holdDist } from "../scripts/dist-lock.mjs";
// @ts-expect-error — plain Node script.
import { ALWAYS_GUARDS } from "../scripts/gate-select.mjs";
// @ts-expect-error — plain Node script.
import { importClosure } from "../scripts/import-closure.mjs";
import { REPO_ROOT } from "./helpers/corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

const gate = "scripts/check-quick.mjs";

it("batches by command length, runs each filter once and retains the first failed batch", async ({ task }) => {
  expect(task.timeout).toBe(60_000);
  await withTmpDir((cwd) => {
    const put = (file: string, text = "") => {
      mkdirSync(dirname(join(cwd, file)), { recursive: true });
      writeFileSync(join(cwd, file), text, { mode: 0o755 });
    };
    for (const f of importClosure(REPO_ROOT, [gate])) {
      mkdirSync(dirname(join(cwd, f)), { recursive: true });
      copyFileSync(join(REPO_ROOT, f), join(cwd, f));
    }
    for (const f of ALWAYS_GUARDS) put(f);
    put("package.json", '{"workspaces": []}');
    const git = (...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
    git("init", "-q");
    git("add", "-A");
    git("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-qm", "base");

    // Record the filters that would actually run, including Vitest's substring matches.
    const long = Array.from({ length: 160 }, (_, i) => `test/case ${i}-${"a".repeat(70)}.test.ts`);
    long.unshift("packages/x/test/z.test.ts");
    long.push("test/z.test.ts");
    const short = long.map((_, i) => `test/${i}.test.ts`);
    for (const f of long) put(f);
    git("add", "-A");
    const bin = join(cwd, ".git");
    put(".git/npx", `#!/bin/sh\nexec "${process.execPath}" "${join(bin, "tool.cjs")}" "$@"\n`);
    put(".git/npx.cmd", `@"${process.execPath}" "${join(bin, "tool.cjs")}" %*\r\n`);
    put(
      ".git/tool.cjs",
      `
      const fs = require("node:fs");
      const args = process.argv.slice(2);
      if (args[0] !== "vitest") process.exit(0);
      const files = ${JSON.stringify([...long, ...short, ...ALWAYS_GUARDS])};
      const ran = files.filter(f => args.some(a => a.endsWith(".test.ts") && f.includes(a)) && !args.includes("--exclude=" + f));
      fs.appendFileSync(".git/calls", JSON.stringify({ args, ran }) + "\\n");
      // A command line the shell refuses: nothing ran, and no reporter wrote a word.
      if (process.env.REFUSE && ran.includes(${JSON.stringify(long[1])})) process.exit(1);
      if (process.env.SLOW_TESTS_OUT) fs.writeFileSync(process.env.SLOW_TESTS_OUT, "[]");
      const prefix = "--outputFile.json=";
      const out = args.find(a => a.startsWith(prefix));
      if (out) fs.writeFileSync(out.slice(prefix.length), JSON.stringify({ testResults: ran.map(name => ({name: require("node:path").resolve(name)})) }));
      if (ran.includes(${JSON.stringify(long[1])})) process.exit(7);
    `,
    );
    const path = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
    const run = (...args: string[]) => gateWith({}, ...args);
    const gateWith = (extra: NodeJS.ProcessEnv, ...args: string[]) => {
      put(".git/calls");
      const r = spawnSync(process.execPath, [gate, ...args], {
        cwd,
        env: { ...process.env, ...extra, [path]: bin + delimiter + process.env[path] },
        encoding: "utf8",
      });
      const calls = readFileSync(join(bin, "calls"), "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { args: string[]; ran: string[] });
      return { ...r, calls };
    };
    const full = run("--base", "HEAD", "--no-drift");
    const refused = gateWith({ REFUSE: "1" }, "--base", "HEAD", "--no-drift");
    expect(refused.status, refused.stderr).toBe(1);
    expect(refused.stderr).toMatch(/✗ vitest: [^\n]*batch \d+ of \d+\) did not start \(/);
    expect(refused.stderr).toMatch(/check:quick: 1 of \d+ did not start in /);
    expect(refused.stderr).not.toMatch(/✗ vitest: [^\n]* failed/);
    expect(refused.stderr).not.toContain("steps failed");
    for (const f of short) put(f);
    for (const r of [full, run("--only", ...long)]) {
      expect(r.status, r.stderr).toBe(7);
      const batches = r.calls.filter((c) => c.ran.some((f) => long.includes(f)));
      expect(batches.length).toBeGreaterThan(1);
      expect(batches.flatMap((c) => c.ran).sort()).toEqual([...long].sort());
      for (const { args } of batches) {
        expect(["npx", ...args].map((a) => `"${a}"`).join(" ").length).toBeLessThan(8191);
        expect(args).toContain("--reporter=default");
      }
      expect(r.stderr).not.toContain("did not start");
    }
    const small = run("--only", ...short);
    expect(small.status, small.stderr).toBe(0);
    expect(small.calls).toHaveLength(1);
    expect(small.calls[0]?.ran.sort()).toEqual([...short].sort());
  });
}, 60_000);

it("reports a failed start separately from a test failure", async () => {
  await withTmpDir(async (cwd) => {
    const dist = holdDist(cwd, "check:quick");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const name of [join(cwd, "missing"), "invalid\0command"]) {
        error.mockClear();
        const onFailedStart = vi.fn();
        expect(await dist.run(name, [], { cwd, onFailedStart })).toBe(1);
        expect(onFailedStart).toHaveBeenCalledTimes(1);
        expect(error.mock.calls.flat().join()).toContain("did not start");
      }
      const onFailedStart = vi.fn();
      expect(await dist.run(process.execPath, ["-e", "process.exit(3)"], { cwd, onFailedStart })).toBe(3);
      expect(onFailedStart).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
}, 10_000);
