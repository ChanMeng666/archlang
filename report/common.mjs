// Run from the repository root after npm ci and npm run build.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { compile, describe, lint, makeVirtualWorld } from "../dist/index.js";

export const plan = (body) => 'plan "P" {\n' + body + '\n}\n';
export const project = (root, files = {}) =>
  Object.fromEntries(Object.entries({ "main.arch": root, ...files }).map(([k, v]) => [k, plan(v)]));

export function inspect(files) {
  const source = files["main.arch"];
  const opts = { world: makeVirtualWorld(files), noCache: true };
  const c = compile(source, opts);
  return { c, desc: describe(source, opts), lint: lint(source, opts) };
}

// A private directory per project. No existing .arch files are changed.
export function cliProject(files, test) {
  const dir = mkdtempSync(resolve("report", "run-"));
  try {
    for (const [path, source] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), source);
    }
    function run(verb, ...args) {
      const argv = [resolve("dist/cli.js"), verb, ...args];
      const r = spawnSync(process.execPath, argv, { cwd: dir, encoding: "utf8" });
      if (r.error || r.signal || ![0, 2].includes(r.status)) throw r.error ?? Error(r.stderr + r.stdout);
      return { exit: r.status, out: args.includes("--json") ? JSON.parse(r.stdout) : r.stdout, err: r.stderr };
    }
    return test(run);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
