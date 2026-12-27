// Linux fixtures for the public CLI. All outputs, including default paths, stay in a fresh directory.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export const cli = resolve("dist/cli.js");
export const plan = 'plan "P" { room id=r at (0,0) size 3000x4000 }';
export const variable = 'plan "P" { let W = 3000\n room id=r at (0,0) size W x 4000 }';
export const house =
  'plan "家" { level -1 "底" { room id=r at (0,0) size 3000x4000 label "" }\n level 2 "顶" { room id=z at (0,0) size 4000x5000 label "卧室" } }';
export const wall = 'plan "P" {wall exterior thickness 100 {(0,0)(3000,0)(3000,2000)(0,2000) close}}';
export const md = "```arch\n" + plan + "\n```\n";
export const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const doc = readFileSync("docs/cli-reference.md", "utf8");
export const verbs = Array.from(doc.matchAll(/^### .archlang (\w+)/gm), (m) => m[1]);
export const aliases = { capabilities: "manifest", init: "new", markdown: "md" };

export async function sandbox(fn) {
  const cwd = mkdtempSync(resolve("report/.cli-"));
  const path = (file) => resolve(cwd, file);
  const put = (file, text) => writeFileSync(path(file), text);
  const read = (file) => readFileSync(path(file), "utf8");
  const bytes = (file) => readFileSync(path(file));
  const has = (file) => existsSync(path(file));
  // No real package manager or update lookup. The stub also makes stdout routing observable.
  mkdirSync(path("bin"));
  writeFileSync(
    path("bin/npm"),
    '#!/bin/sh\ncase "$1" in\nview) echo 999.0.0;;\ninstall) echo installer-output; exit 1;;\n*) exit 1;;\nesac\n',
    { mode: 0o755 },
  );
  const env = { ...process.env, PATH: path("bin"), npm_config_user_agent: "npm/11", HOME: cwd };
  let count = 0;
  function run(cmd, input = plan, options = {}) {
    count++;
    const args = Array.isArray(cmd) ? cmd : cmd.split(" ");
    const r = spawnSync(process.execPath, [cli, ...args], {
      cwd,
      env,
      input,
      timeout: 10000,
      maxBuffer: 5e6,
      killSignal: "SIGKILL",
      ...options,
    });
    if (r.error && r.error.code !== "ETIMEDOUT") throw r.error;
    const out = r.stdout.toString(),
      err = r.stderr.toString();
    let json;
    try {
      json = JSON.parse(out);
    } catch {}
    return {
      code: r.status,
      signal: r.signal,
      timeout: r.error?.code === "ETIMEDOUT",
      out,
      err,
      json,
      bytes: r.stdout,
    };
  }
  try {
    put("p.arch", plan);
    put("v.arch", variable);
    put("h.arch", house);
    put("b.arch", "?");
    put("d.md", md);
    await fn({ cwd, path, put, read, bytes, has, run, env });
    console.log("CLI calls via run()", count);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
