import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export const roots = {
  main: resolve(process.env.MAIN || "."),
  merged: resolve(process.env.MERGED || "../hunt32-merged"),
};
const hash = (s) => createHash("sha256").update(s).digest("hex");

export async function harness(root) {
  const { runCli } = await import(resolve(root, "src/cli/run.ts"));
  const { connect, call } = await import(resolve(root, "packages/mcp/test/helpers.ts"));
  const core = await import(resolve(root, "dist/index.js"));
  const client = await connect();
  const dir = mkdtempSync(resolve(root, "../hunt32-files-"));
  const file = join(dir, "test.arch");
  async function cli(args, input = "") {
    let out = "",
      err = "";
    const status = await runCli(args, {
      stdout: {
        write: (c) => {
          out += c;
        },
      },
      stderr: {
        write: (c) => {
          err += c;
        },
      },
      readStdin: () => Buffer.from(input),
      cwd: () => process.cwd(),
      env: process.env,
    });
    const json = out.trimStart().startsWith("{") ? JSON.parse(out) : {};
    return { out, err, status, json };
  }
  async function disk(source, name, flags = []) {
    writeFileSync(file, source);
    const results = [];
    for (let pass = 1; pass <= 2; pass++) {
      const args = [name, file, ...flags];
      if (name === "repair") args.push("-o", file);
      else args.push("--json");
      const r = await cli(args);
      const bytes = readFileSync(file);
      const text = bytes.toString("utf8");
      assert.ok(Buffer.from(text).equals(bytes));
      if (r.json.written_hash) assert.equal(r.json.written_hash, hash(text));
      results.push({ ...r, text });
    }
    return results;
  }
  async function mcp(source, name, extra = {}) {
    const results = [];
    const args = name === "edit" ? { ...extra, expected_hash: hash(source) } : extra;
    let text = source;
    for (let pass = 1; pass <= 2; pass++) {
      const json = await call(client, name, { source: text, ...args });
      if (json.source_hash) assert.equal(json.source_hash, hash(text));
      if (name === "reroll") {
        for (const s of [...json.suggestions].sort((a, b) => b.span.start - a.span.start)) {
          text = text.slice(0, s.span.start) + s.replacement + text.slice(s.span.end);
        }
      } else text = json.formatted ?? json.source ?? text;
      if (json.output_hash) assert.equal(json.output_hash, hash(text));
      results.push({ json, text, status: json.ok ? 0 : 2 });
    }
    return results;
  }
  async function close() {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  }
  return { core, disk, mcp, cli, close, dir };
}
export function snapshot(core, text) {
  const { svg, errors, diagnostics } = core.compile(text, { noCache: true });
  assert.deepEqual(errors, [], text);
  const desc = core.describe(text);
  const lint = core.lint(text).map((v) => [v.code, v.message]);
  return { svg: hash(svg), desc, lint, codes: diagnostics.map((v) => v.code) };
}
