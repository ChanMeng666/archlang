// node --import tsx report/disk.mjs [row]. Uses the CLI entry point in-process,
// including its real filesystem handlers. No input paths are accepted.
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { runCli } from "../src/cli/run.ts";
import { compile, lint, makeVirtualWorld } from "../dist/index.js";
import { count, generate, routesStart } from "./generate.mjs";

const scratch = mkdtempSync("report/.disk-");
const path = (f) => join(scratch, f);
const read = (f) => readFileSync(path(f), "utf8");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const main = "p.arch";
const only = process.argv[2]?.match(/^\d+$/)?.[0];
const stats = {},
  examples = {},
  flags = {};
const inc = (k) => (stats[k] = (stats[k] ?? 0) + 1);
export const flagged = new Set();
async function cli(args) {
  let stdout = "",
    stderr = "";
  const status = await runCli(args, {
    stdout: {
      write: (s) => {
        stdout += s;
      },
    },
    stderr: {
      write: (s) => {
        stderr += s;
      },
    },
    readStdin() {
      throw new Error("unexpected stdin");
    },
    env: {},
    cwd: () => process.cwd(),
  });
  if (only) console.log(args, status, stdout, stderr);
  assert.ok(status === 0 || status === 2, stderr);
  return { status, ...(args.includes("--json") ? JSON.parse(stdout) : {}) };
}
async function check({ files, i, name }) {
  const flag = (key) => {
    flagged.add(i);
    examples[key] ??= i;
    flags[key] = (flags[key] ?? 0) + 1;
  };
  inc("plans");
  for (const [file, source] of Object.entries(files)) writeFileSync(path(file), source);
  const src = files[main];
  const fix = ["fix", path(main), "--json"];
  const pre = await cli([...fix, "--dry-run"]);
  assert.equal(pre.wrote, false);
  assert.equal(read(main), src);
  const result = await cli(fix);
  const output = read(main);
  for (const k of ["status", "ok", "diff", "passes", "applied", "skipped", "unresolved", "output_hash"])
    assert.deepEqual(pre[k], result[k], i + " " + k);
  assert.equal(result.wrote, output !== src);
  assert.equal(pre.output_hash, hash(output));
  assert.equal(result.source_hash, hash(src));
  if (result.wrote) {
    inc("writes");
    assert.equal(result.written_hash, hash(output));
    const opts = { world: makeVirtualWorld(files), noCache: true };
    const actual = [...compile(output, opts).diagnostics, ...lint(output, opts)].filter((d) => d.severity === "error");
    assert.equal(result.ok, actual.length === 0);
    if (result.passes > 1) inc("multiplePasses");
    if (result.passes === 4) inc("fourPasses");
    if (actual.length) inc("writesWithErrors");
    if (result.ok && result.unresolved.length) inc("okResidual");
  }
  if (files["a.arch"]) assert.equal(read("a.arch"), files["a.arch"]);
  writeFileSync(path(main), src);
  const report = await cli(["repair", path(main), "--json"]);
  assert.equal(read(main), src);
  const out = "out.arch";
  writeFileSync(path(out), "unchanged");
  const file = await cli(["repair", path(main), "-o", path(out), "--quiet"]);
  if (file.status === 2) {
    inc("refused");
    assert.equal(read(out), "unchanged");
    if (report.changed) flag("repair changed but refused " + name);
  } else {
    inc("fileOutputs");
    if (report.changed) inc("fileMoves");
    if (report.output_hash !== hash(read(out))) {
      const canonical = (s) => s.replace(/\r\n?/g, "\n");
      if (canonical(report.source) === canonical(read(out))) flag("C2");
      else flag("repair text " + name);
    }
  }
  if (files["a.arch"]) assert.equal(read("a.arch"), files["a.arch"]);
  assert.equal(read(main), src);
}
try {
  if (only) await check(generate(Number(only)));
  else for (let i = process.argv.includes("--routes") ? routesStart : 0; i < count; i++) await check(generate(i));
  console.log({ stats, flags, examples, flagged: flagged.size });
  if (process.argv.includes("--rows")) console.log("diskRows", JSON.stringify([...flagged]));
} finally {
  rmSync(scratch, { force: true, recursive: true });
}
