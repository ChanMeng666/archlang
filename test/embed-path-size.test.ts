/** scripts/embed-path-size.mjs as `check:quick` runs it (RM9.602): the brief verdict, its warning, and which builds it reuses. */

import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { buildSync } from "esbuild";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { noteReading, stamp } from "../scripts/dist-fresh.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const EMBED = "console.log('embed');\n";
const gz = (text: string) => gzipSync(text).length;

/** A checkout with a built playground of one chunk per role, and budgets the given bytes above what it measures. */
const checkout = (embedHeadroom: number) => {
  const dir = mkdtempSync(join(tmpdir(), "embed-path-size-"));
  dirs.push(dir);
  const write = (f: string, text: string) => {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  };
  for (const f of [
    "scripts/embed-path-size.mjs",
    "scripts/dist-fresh.mjs",
    "playground/scripts/chunk-walk.mjs",
    "playground/scripts/startup-contents.mjs",
  ]) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    copyFileSync(join(ROOT, f), join(dir, f));
  }
  const page = (js: string) => `<script type="module" src="./assets/${js}"></script>`;
  write("playground/dist/embed.html", page("embed-1.js"));
  write("playground/dist/index.html", page("index-1.js"));
  write("playground/dist/assets/embed-1.js", EMBED);
  write(
    "playground/dist/assets/index-1.js",
    'import("./compiler-1.js");import("./describe-1.js");import("./actions-1.js");import("./samples-1.js");import("./examples-1.js");import("./compile-worker-1.js");',
  );
  for (const c of ["compiler", "describe", "actions", "samples", "examples", "compile-worker"])
    write(`playground/dist/assets/${c}-1.js`, `/* ${c} */`);
  write(
    "playground/e2e/startup-chunks.baseline.json",
    JSON.stringify({
      embedPathBudget: gz(EMBED) + embedHeadroom,
      compilerPathBudget: 9000,
      firstUsePathBudget: 9000,
    }),
  );
  const run = (...args: string[]) => {
    const bin = join(dir, "bin");
    const path = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
    return spawnSync(process.execPath, [join(dir, "scripts/embed-path-size.mjs"), ...args], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, [path]: `${bin}${delimiter}${process.env[path]}` },
    });
  };
  return { dir, write, run };
};

describe("scripts/embed-path-size.mjs --brief", () => {
  it("fails below budget when the entry bundles room-card's editor selector", () => {
    const { dir, write, run } = checkout(1000);
    const entry = "playground/dist/assets/index-1.js";
    const imports = readFileSync(join(dir, entry), "utf8");
    for (const selector of [".cm-content", ".cm-editor"]) {
      write("playground/src/room-card.ts", `document.body.closest("${selector}");`);
      const bundle = buildSync({
        absWorkingDir: dir,
        stdin: { contents: 'import "./room-card.js";', resolveDir: join(dir, "playground/src") },
        bundle: true,
        minify: true,
        write: false,
      });
      write(entry, bundle.outputFiles[0]!.text + imports);
      const result = run("--no-build", "--brief");
      expect(result.status, result.stderr).toBe(selector === ".cm-content" ? 1 : 0);
      if (selector === ".cm-content") expect(result.stderr).toMatch(/assets\/index-1\.js.*cm-content/);
    }
  }, 30_000);

  it("rejects editor markers in boot dependencies and embed, even below budget", () => {
    const { write, run } = checkout(1000);
    const asset = (name: string, text: string) => write(`playground/dist/assets/${name}-1.js`, text);
    const leak = 'target.closest(".cm-content");';
    asset("edit-mode", leak);
    asset("samples", 'import("./edit-mode-1.js");');
    expect(run("--no-build").status).toBe(0);
    asset("samples", 'import "./room-card-1.js";');
    asset("room-card", leak);
    const boot = run("--brief", "--no-build");
    expect(boot.status).toBe(1);
    expect(boot.stderr).toMatch(/assets\/room-card-1\.js.*cm-content/);
    asset("room-card", "");
    asset("embed", 'target.closest(".cm-gutters");');
    const embed = run("--json", "--no-build");
    expect(embed.status).toBe(1);
    expect(embed.stderr).toMatch(/assets\/embed-1\.js.*cm-gutters/);
    expect(JSON.parse(embed.stdout).within).toBe(true);
    asset("embed", EMBED);
    expect(run("--no-build").status).toBe(0);
  }, 30_000);

  it("prints the measure, the budget and what is left of each path; exit 1 one byte over, 0 on the budget", () => {
    const total = gz(EMBED);
    const exact = checkout(0).run("--no-build", "--brief");
    expect(exact.status, exact.stderr).toBe(0);
    expect(exact.stdout.trimEnd().split("\n")).toHaveLength(3);
    expect(exact.stdout).toMatch(new RegExp(`embedPathBudget +${total} B gzip of ${total} B, 0 B left  ! under 500 B`));
    expect(exact.stdout).toMatch(/compilerPathBudget +\d+ B gzip of 9,000 B, 8,\d{3} B left\n/);
    expect(exact.stdout).toMatch(/firstUsePathBudget +\d+ B gzip of 9,000 B, 8,\d{3} B left\n/);

    const over = checkout(-1).run("--no-build", "--brief");
    expect(over.status, over.stderr).toBe(1);
    expect(over.stdout).toContain(`of ${total - 1} B, OVER by 1 B`);
  }, 30_000);

  it("warns under 500 bytes of headroom, not at 500", () => {
    expect(checkout(499).run("--no-build", "--brief").stdout).toContain("499 B left  ! under 500 B left");
    expect(checkout(500).run("--no-build", "--brief").stdout).not.toContain("!");
  }, 30_000);

  it("refuses two flags that say opposite things", () => {
    const { run } = checkout(0);
    expect(run("--brief", "--json").status).toBe(2);
    expect(run("--no-build", "--reuse-dist").status).toBe(2);
  }, 30_000);

  it("reuses a dist/ only when its record is of this source; a failed build shows its output, exit 2", () => {
    const { dir, write, run } = checkout(0);
    execFileSync("git", ["init", "-q"], { cwd: dir });
    const log = join(dir, "calls.log");
    write(
      "bin/npm.mjs",
      `import { appendFileSync, existsSync } from "node:fs";\nappendFileSync(${JSON.stringify(log)}, process.argv.at(-1) + "\\n");\n` +
        `if (existsSync(${JSON.stringify(join(dir, "broken"))})) { console.log("why it broke"); process.exit(1); }\n`,
    );
    writeFileSync(join(dir, "bin/npm"), `#!/bin/sh\nexec "${process.execPath}" "${join(dir, "bin/npm.mjs")}" "$@"\n`, {
      mode: 0o755,
    });
    write("bin/npm.cmd", `@"${process.execPath}" "${join(dir, "bin/npm.mjs")}" %*\r\n`);
    const builds = (...args: string[]) => {
      if (existsSync(log)) rmSync(log);
      const r = run("--brief", ...args);
      return { status: r.status, stderr: r.stderr, ran: readFileSync(log, "utf8").trim().split("\n") };
    };
    const both = ["build", "playground:build:only"];
    write("src/a.ts", "export const a = 1;\n");
    write("dist/index.d.ts", "");
    // Newer than its source by the clock, but no record says what it was built from.
    expect(builds("--reuse-dist").ran).toEqual(both);
    noteReading(dir);
    stamp(dir);
    expect(builds("--reuse-dist")).toMatchObject({ status: 0, ran: ["playground:build:only"] });
    expect(builds().ran).toEqual(both);
    // The same source under another version of a build tool is another build, tsup's own esbuild first.
    const tool = (at: string, version: string) => write(`node_modules/${at}/package.json`, JSON.stringify({ version }));
    for (const [at, version] of [
      ["tsup", "1.0.0"],
      ["esbuild", "1.0.0"],
      ["esbuild", "1.0.1"],
      ["tsup/node_modules/esbuild", "2.0.0"],
    ] as const) {
      tool(at, version);
      expect(builds("--reuse-dist").ran, `${at} ${version}`).toEqual(both);
      noteReading(dir);
      stamp(dir);
      expect(builds("--reuse-dist").ran, `${at} ${version}, built again`).toEqual(["playground:build:only"]);
    }
    write("src/a.ts", "export const a = 2;\n");
    expect(builds("--reuse-dist").ran).toEqual(both);
    write("broken", "");
    const red = builds("--reuse-dist");
    expect(red).toMatchObject({ status: 2, ran: ["build"] });
    expect(red.stderr).toContain("why it broke");
    // Said before the build starts, so a run killed in it has said it.
    expect(red.stderr.split("\n")[0]).toContain("stopped before it ends, it leaves no dist/: run `npm run build`");
  }, 30_000);
});
