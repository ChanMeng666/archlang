// Copy the public build outside the checkout's node_modules resolution tree.
// All npm operations use local file: paths in a disposable project with offline mode enabled.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { openSync } from "fontkit";
import { fontPath } from "@chanmeng666/archlang-font-cjk";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dir = mkdtempSync(join(dirname(resolve(root)), "hunt06-"));
const cjk = "@chanmeng666/archlang-font-cjk";
const resvg = "@resvg/resvg-js";
const modules = (name) => join(root, "node_modules", name);
const source = (name) => 'plan "P" { paper A4 room at (0,0) size 4000x3000 label "' + name + '" }';
function invoke(cwd, format, name, args) {
  const proc = spawnSync(process.execPath, [join(dir, "dist/cli.js"), "compile", "-", "-f", format, ...args], {
    cwd,
    input: source(name),
    timeout: 15000,
    env: {
      ...process.env,
      npm_config_offline: "true",
      npm_config_ignore_scripts: "true",
      npm_config_audit: "false",
      npm_config_fund: "false",
      npm_config_update_notifier: "false",
      npm_config_user_agent: "npm",
    },
  });
  if (proc.error) throw proc.error;
  return proc;
}
function run(cwd, format, name, ...extra) {
  const proc = invoke(cwd, format, name, ["--json=brief", ...extra]);
  const text = proc.stdout.toString();
  const prefix = text.slice(0, text.indexOf("{"));
  const result = JSON.parse(text.slice(prefix.length));
  console.log(
    format,
    name,
    extra.join(" "),
    proc.status,
    JSON.stringify(prefix),
    result.error ?? result.diagnostics.map((d) => d.code),
    result.fix ?? "",
  );
  return result;
}
function project(cwd, dependencies) {
  mkdirSync(cwd, { recursive: true });
  const specs = Object.fromEntries(dependencies.map((pkg) => [pkg, "file:" + modules(pkg)]));
  writeFileSync(join(cwd, "package.json"), JSON.stringify({ type: "module", private: true, dependencies: specs }));
}
function link(name) {
  const target = join(dir, "node_modules", name);
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(modules(name), target, "dir");
}
try {
  mkdirSync(join(dir, "dist"));
  for (const f of readdirSync(join(root, "dist"))) {
    if (f.endsWith(".js") || f === "assets") cpSync(join(root, "dist", f), join(dir, "dist", f), { recursive: true });
  }
  project(dir, []);
  for (const format of ["pdf", "png"]) assert.equal(run(dir, format, "A").code, "E_PNG_DEPENDENCY");
  const nested = join(dir, "project");
  project(nested, ["pdfkit"]);
  run(nested, "pdf", "A", "--install");
  const resolved = createRequire(join(nested, "package.json")).resolve("pdfkit");
  console.log("project resolves pdfkit", !!resolved);
  run(nested, "pdf", "A");
  project(dir, ["pdfkit"]);
  run(dir, "pdf", "A", "--install");
  assert.equal(run(dir, "pdf", "A").ok, true);
  project(dir, ["pdfkit", resvg]);
  const binary = invoke(dir, "png", "A", ["-w", "320", "--install", "-o", "-"]);
  const sig = Buffer.from("89504e470d0a1a0a", "hex");
  const offset = binary.stdout.indexOf(sig);
  console.log(
    "png --install -o -",
    binary.status,
    "signature offset",
    offset,
    "prefix",
    JSON.stringify(binary.stdout.subarray(0, Math.max(0, offset)).toString()),
  );
  assert.ok(offset >= 0);
  const faces = [openSync(join(root, "assets/fonts/Roboto-Regular.ttf")), openSync(fontPath)];
  const names = ["室", "𠮷", "→"];
  for (const name of names)
    console.log(
      name,
      faces.map((f) => f.glyphForCodePoint(name.codePointAt(0)).id),
    );
  const probe = (name) => {
    for (const format of ["pdf", "png"]) {
      const result = run(dir, format, name);
      assert.equal(result.ok, true);
      if (result.diagnostics.length) console.log(result.diagnostics[0].message);
    }
  };
  for (const name of names) probe(name);
  link(cjk);
  for (const name of names) probe(name);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
