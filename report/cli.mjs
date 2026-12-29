// Run from the checkout. Only fresh scratch files created by this script are written.
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const dir = mkdtempSync(resolve("report/.run-"));
const path = (name) => join(dir, name);
const hash = (s) => createHash("sha256").update(s).digest("hex");
const cli = resolve("dist/cli.js");
function run(args, input) {
  const r = spawnSync(process.execPath, [cli, ...args.split(" ")], { cwd: dir, input, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return args.includes("--json") ? JSON.parse(r.stdout) : r.stdout;
}
const furniture = "wall exterior thickness 200 { (0,0) (3000,0) }\nfurniture sofa at (800,50) size 1200x700";
try {
  const src = 'plan "P" { height 0 }';
  const pipe = run("fix - --json", src);
  console.log("pipe", {
    wrote: pipe.wrote,
    target: pipe.target,
    source: "source" in pipe,
    written_hash: "written_hash" in pipe,
  });
  for (const eol of ["", "\n"]) {
    writeFileSync(path("p.arch"), src + eol);
    const preview = run("fix p.arch --dry-run --json");
    assert.equal(readFileSync(path("p.arch"), "utf8"), src + eol);
    const patch = spawnSync("git", ["apply", "--check", "-"], { cwd: dir, input: preview.diff, encoding: "utf8" });
    const write = run("fix p.arch --json");
    const result = readFileSync(path("p.arch"), "utf8");
    assert.equal(preview.diff, write.diff);
    assert.equal(preview.output_hash, hash(result));
    assert.equal(write.written_hash, hash(result));
    console.log(
      "patch",
      JSON.stringify({ eol, diff: preview.diff, check: patch.status, stderr: patch.stderr, result }),
    );
  }
  for (const eol of ["\n", "\r\n", "\r"]) {
    const src = ('plan "P" {\n' + furniture + "\n}\n").replaceAll("\n", eol);
    writeFileSync(path("p.arch"), src);
    const pre = run("repair p.arch --json");
    assert.equal(pre.output_hash, hash(pre.source));
    run("repair p.arch -o out.arch");
    const result = readFileSync(path("out.arch"), "utf8");
    assert.equal(pre.source.replaceAll("\n", eol), result);
    console.log(
      "repair",
      JSON.stringify({
        eol,
        preview: pre.source.length,
        written: result.length,
        sameHash: pre.output_hash === hash(result),
      }),
    );
  }
  const imp = 'import "a.arch": box\n';
  const plain = 'plan "P" {\n' + furniture + "\n}";
  const main = plain.replace(furniture, imp + furniture);
  writeFileSync(path("a.arch"), 'plan "A" { component box() {} }');
  writeFileSync(path("p.arch"), main);
  const before = readFileSync(path("a.arch"));
  const c = run("compile p.arch --json");
  const l = run("lint p.arch --json");
  const r = run("repair p.arch --json");
  run("repair p.arch -o out.arch");
  assert.deepEqual(readFileSync(path("a.arch")), before);
  console.log("import", {
    ok: c.ok,
    lint: l.diagnostics.map((d) => d.code),
    changed: r.changed,
    reason: r.unresolved[0]?.reason,
    sameFile: readFileSync(path("out.arch"), "utf8") === main,
    controlChanged: run("repair - --json", plain).changed,
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
