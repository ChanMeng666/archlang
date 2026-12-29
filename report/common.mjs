// Use the CLI's own dispatcher, argv and real file IO. --binary also checks the built process.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { runCli } from "../src/cli/run.ts";
import { compile } from "../dist/index.js";

export const seed = 0x28c0de;
export function random(offset = 0) {
  let state = seed + offset;
  return (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((n * state) / 2 ** 32);
  };
}
export const hash = (text) => createHash("sha256").update(text).digest("hex");
export const plan = (...lines) => ['plan "P" {', ...lines, "}", ""].join("\n");
export const errors = (s) => compile(s, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
export function valid(s) {
  assert.deepEqual(errors(s), [], s);
}
export function equalBytes(s, t) {
  assert.deepEqual(Buffer.from(s), Buffer.from(t));
}

const verbose = process.argv.includes("--show");
const binary = process.argv.includes("--binary");
const cliPath = resolve("dist/cli.js");
export async function run(...argv) {
  argv.push("--json");
  let stdout = "",
    stderr = "",
    status;
  if (binary) {
    ({ status, stdout, stderr } = spawnSync(process.execPath, [cliPath, ...argv], { encoding: "utf8" }));
  } else {
    status = await runCli(argv, {
      stdout: {
        write(chunk) {
          stdout += chunk;
        },
      },
      stderr: {
        write(chunk) {
          stderr += chunk;
        },
      },
      readStdin: () => Buffer.alloc(0),
      cwd: () => process.cwd(),
      env: {},
    });
  }
  if (verbose) console.log("arch", argv.join(" "), "exit", status, stdout, stderr);
  assert.ok([0, 2].includes(status), JSON.stringify({ argv, status, stdout, stderr }));
  return { status, ...JSON.parse(stdout) };
}
export async function scratch(work) {
  const home = process.cwd(),
    dir = mkdtempSync(resolve("report/.run-"));
  process.chdir(dir);
  try {
    await work();
  } finally {
    process.chdir(home);
    for (const name of ["a.arch", "b.arch", "c.arch"]) {
      const path = resolve(dir, name);
      if (existsSync(path)) unlinkSync(path);
    }
    rmdirSync(dir);
  }
}
export function put(s, name = "a.arch") {
  if (verbose) console.log(name, JSON.stringify(s));
  writeFileSync(name, s);
}
export const get = (name = "a.arch") => readFileSync(name);
export async function compare(a, b, lock) {
  valid(a);
  valid(b);
  put(a);
  put(b, "b.arch");
  const d = await run("diff", "a.arch", "b.arch");
  const i = await run("impact", "b.arch", "--against", "a.arch", ...(lock ? ["--lock", lock] : []));
  equalBytes(get(), a);
  equalBytes(get("b.arch"), b);
  assert.ok(d.ok && i.coverage.elements.status === "compared");
  const rows = (r) => r.map(({ kind, id, change, detail }) => [kind, id, change, detail]).sort();
  const groups = ["rooms", "walls", "openings", "furniture", "other"];
  assert.deepEqual(rows(groups.flatMap((k) => d[k].changed)), rows(i.changed));
  if (a === b) {
    assert.deepEqual(i.changed, []);
    assert.deepEqual(i.diagnostics.broke, []);
    assert.deepEqual(i.diagnostics.healed, []);
    assert.equal(i.status, 0);
    if (lock) assert.ok(i.lock.checked && i.lock.ok);
  }
  return { d, i };
}
