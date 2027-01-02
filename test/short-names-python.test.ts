/** The Python package `archlang` (short-names/pypi) hands its work to npx unchanged; a fake npx, no network. */

import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PKG = fileURLToPath(new URL("../short-names/pypi/", import.meta.url));
const windows = process.platform === "win32";
const probe = spawnSync(
  windows ? "python" : "python3",
  ["-c", "import sys; print(sys.executable); sys.exit(sys.version_info < (3, 9))"],
  { encoding: "utf8", timeout: 10_000 },
);
const available = probe.status === 0;
if (!available) console.warn("short-names/pypi: Python 3.9 or later unavailable, skipping");
const python = available ? probe.stdout.trim() : "python3";

const SPEC = /^PACKAGE = "(.+)"$/m.exec(readFileSync(join(PKG, "src/archlang/_run.py"), "utf8"))?.[1];
const PLAN = 'plan "客厅" {\r\n}\n';

/** Records its arguments and standard input, then answers what the test asked for. */
const FAKE = `
const fs = require("node:fs");
fs.writeFileSync(process.env.FAKE_RECORD, JSON.stringify({ args: process.argv.slice(2), stdin: fs.readFileSync(0, "utf8") }));
process.stdout.write(process.env.FAKE_STDOUT || "");
process.stderr.write(process.env.FAKE_STDERR || "");
process.exitCode = Number(process.env.FAKE_EXIT || 0);
`;

describe.skipIf(!available && !process.env.CI)("the Python entry point", { timeout: 30_000 }, () => {
  let dir: string;
  let fake: string;
  let record: string;

  const executable = (file: string, text: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    chmodSync(file, 0o755);
  };

  beforeAll(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), "short-names-")));
    fake = join(dir, "npm 目录");
    record = join(dir, "record.json");
    const script = `#!${process.execPath}\n${FAKE}`;
    executable(join(fake, "npx"), script);
    // On Windows the package must start npx-cli.js itself: this npx.cmd only fails.
    executable(join(fake, "npx.cmd"), "@exit /b 99\r\n");
    executable(join(fake, "node_modules/npm/bin/npx-cli.js"), script);
    // Commands that must never run: their own exit code would show.
    for (const name of ["archlang", "arch"]) {
      executable(join(fake, name), "#!/bin/sh\nexit 98\n");
      executable(join(fake, `${name}.cmd`), "@exit /b 98\r\n");
    }
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  function run(args: string[], opts: { path?: string[]; input?: string; env?: Record<string, string> } = {}) {
    rmSync(record, { force: true });
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== "PATH"));
    const result = spawnSync(python, args, {
      cwd: dir,
      input: opts.input ?? "",
      encoding: "utf8",
      timeout: 20_000,
      env: {
        ...env,
        PATH: (opts.path ?? [fake, dirname(process.execPath)]).join(delimiter),
        PYTHONPATH: join(PKG, "src"),
        PYTHONDONTWRITEBYTECODE: "1",
        PYTHONIOENCODING: "utf-8",
        FAKE_RECORD: record,
        ...opts.env,
      },
    });
    const seen = existsSync(record)
      ? (JSON.parse(readFileSync(record, "utf8")) as { args: string[]; stdin: string })
      : null;
    return { ...result, seen };
  }

  it("passes every argument, standard input, both outputs and the exit code through", () => {
    const args = ["compile", "平 面.arch", "-o", "a b/图 %PATH% ^&.svg", "", 'say "hi"', "--json", "$HOME", "back\\"];
    const r = run(["-m", "archlang", ...args], {
      input: PLAN,
      env: { FAKE_EXIT: "2", FAKE_STDOUT: '{"ok":false}', FAKE_STDERR: "图 refused" },
    });
    expect(r.seen, r.stderr).toEqual({ args: ["--yes", SPEC, ...args], stdin: PLAN });
    expect([r.status, r.stdout, r.stderr]).toEqual([2, '{"ok":false}', "图 refused"]);
  });

  it("names the scoped npm package at a fixed range that holds this repository's version", () => {
    const [major, minor] = JSON.parse(readFileSync(join(PKG, "../../package.json"), "utf8")).version.split(".");
    const range = /^@chanmeng666\/archlang@\^(\d+)\.(\d+)\.\d+$/.exec(SPEC ?? "");
    expect(range?.[1], "a new major of the core needs a new release of this package").toBe(major);
    expect(Number(range?.[2])).toBeLessThanOrEqual(Number(minor));
  });

  it("compile() sends the source as UTF-8 and returns the SVG", () => {
    const code = `import archlang, sys; sys.stdout.buffer.write(archlang.compile(${JSON.stringify(PLAN)}).encode("utf-8"))`;
    const r = run(["-c", code], { env: { FAKE_STDOUT: "<svg>图</svg>\n", FAKE_STDERR: "a warning" } });
    expect([r.status, r.stdout, r.stderr]).toEqual([0, "<svg>图</svg>\n", ""]);
    expect(r.seen).toEqual({ args: ["--yes", SPEC, "compile", "-", "-o", "-"], stdin: PLAN });
  });

  const CATCH = `import archlang
try:
    archlang.compile("x")
except archlang.ArchLangError as e:
    print(e.returncode, e)`;

  it("compile() raises with the diagnostics as its text", () => {
    const r = run(["-c", CATCH], { env: { FAKE_EXIT: "2", FAKE_STDERR: "error[E_PARSE]: 图\n" } });
    expect(r.stdout.replaceAll("\r\n", "\n"), r.stderr).toBe("2 error[E_PARSE]: 图\n");
  });

  it("says what is missing without Node.js, or without npx, and ends with 1", () => {
    const empty = join(dir, "empty");
    mkdirSync(empty);
    const none = run(["-m", "archlang", "help"], { path: [empty] });
    expect([none.status, none.stdout, none.seen]).toEqual([1, "", null]);
    expect(none.stderr).toMatch(/^archlang: Node\.js was not found\. ArchLang needs Node\.js 18 or later/);
    expect(none.stderr).not.toContain("Traceback");
    expect(run(["-c", CATCH], { path: [empty] }).stdout).toMatch(/^1 Node\.js was not found/);
  });

  it("refuses a Node.js older than 18, and finds no program through a relative PATH entry", () => {
    const old = join(dir, "old node");
    executable(join(old, "node"), "#!/bin/sh\necho 16.20.2,/old/node\n");
    executable(join(old, "node.cmd"), "@echo 16.20.2,C:\\old\\node.exe\r\n");
    const r = run(["-m", "archlang", "help"], { path: [old, fake] });
    expect([r.status, r.seen]).toEqual([1, null]);
    expect(r.stderr).toMatch(/Node\.js 16\.20\.2 at .+ is too old\./);
    expect(run(["-m", "archlang", "help"], { path: [".", "old node", ""] }).stderr).toContain("was not found");
  });

  // On Linux and macOS, the Windows lookup over a folder laid out as Windows has it.
  it.skipIf(windows)("on Windows starts npx-cli.js with the real node, never npx.cmd", () => {
    const script = (root: string) => join(root, "node_modules/npm/bin/npx-cli.js");
    const code =
      "import archlang._run as r\ntry: print(*r._npx(True), sep='\\n')\nexcept r.ArchLangError as e: print(e)";
    const bin = join(dir, "win");
    mkdirSync(bin);
    symlinkSync(process.execPath, join(bin, "node.exe"));
    const real = realpathSync(process.execPath);
    expect(
      run(["-c", code], { path: [bin, fake] })
        .stdout.trim()
        .split("\n"),
    ).toEqual([real, script(fake)]);

    // A version manager's shim: no npm beside npx.cmd, but one beside the node that runs.
    const shim = join(dir, "shim");
    const home = join(dir, "home");
    executable(join(shim, "npx.cmd"), "");
    executable(join(shim, "node.cmd"), `#!/bin/sh\necho "22.1.0,${join(home, "node.exe")}"\n`);
    expect(run(["-c", code], { path: [shim] }).stdout).toMatch(/^npx, which comes with npm, was not found/);
    executable(script(home), "");
    expect(
      run(["-c", code], { path: [shim] })
        .stdout.trim()
        .split("\n"),
    ).toEqual([join(home, "node.exe"), script(home)]);

    executable(join(shim, "npx.exe"), "");
    expect(run(["-c", code], { path: [shim] }).stdout.trim()).toBe(join(shim, "npx.exe"));
  });

  it("parses as Python 3.9, and one version is written in both places", () => {
    const check = `import ast, pathlib
for f in pathlib.Path(${JSON.stringify(join(PKG, "src"))}).rglob("*.py"):
    ast.parse(f.read_text("utf-8"), feature_version=(3, 9)); print(f.name)`;
    const r = run(["-c", check]);
    expect(r.stdout.split(/\r?\n/).filter(Boolean).sort(), r.stderr).toEqual(["__init__.py", "__main__.py", "_run.py"]);
    const project = readFileSync(join(PKG, "pyproject.toml"), "utf8");
    const version = /^version = "(.+)"$/m.exec(project)?.[1];
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(readFileSync(join(PKG, "src/archlang/__init__.py"), "utf8")).toContain(`__version__ = "${version}"`);
    expect(project).toContain("dependencies = []");
  });
});

it("the package carries the repository's licence, and its README opens with what it is", () => {
  const root = new URL("../", import.meta.url);
  expect(readFileSync(join(PKG, "LICENSE"), "utf8")).toBe(readFileSync(new URL("LICENSE", root), "utf8"));
  const [, intro] = readFileSync(join(PKG, "README.md"), "utf8").replaceAll("\r\n", "\n").split("\n\n");
  expect(intro).toMatch(/^This is the Python entry point to ArchLang by Chan Meng\./);
  expect(intro).toContain("@chanmeng666/archlang");
  expect(intro).toMatch(/first run\s+downloads it/);
});
