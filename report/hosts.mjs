// Isolated CLI checks. Simulate missing optional modules only inside a child.
import { cli } from "./cli.mjs";
import { isolated } from "./temporary.mjs";
import { writeFileSync as put, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const binary = resolve("dist/cli.js");
const plan = 'plan "P" { room at (0,0) size 3000x3000 }';
function compare(code, pre, post) {
  const codes = (r) => [...new Set([r.code, ...(r.diagnostics ?? []).map((d) => d.code)].filter(Boolean))];
  const ok =
    codes(pre).includes(code) &&
    !codes(post).includes(code) &&
    post.ok !== false &&
    !codes(post).some((k) => k.startsWith("E_"));
  console.log(code, ok ? "pass" : "REVIEW", codes(pre), "->", codes(post));
  if (!ok) process.exitCode = 1;
}
async function json(args, src = plan) {
  const r = await cli([...args, "--json"], src);
  return JSON.parse(r.out);
}
await isolated(async () => {
  mkdirSync("local");
  const lib = 'plan "Lib" { component p() { room at (0,0) size 3000x3000 } }';
  for (const path of ["lib.arch", "lib.txt", "local/lib.arch"]) put(path, lib);
  put("large.arch", "#" + " ".repeat(1048576) + "\n" + lib);
  const mod = (path, root = ".") =>
    json(["describe", "-", "--import-root", root], 'plan "P" { import "' + path + '": p p() }');
  compare("E_IMPORT_NOT_ARCH", await mod("lib.txt"), await mod("lib.arch"));
  const beside = await mod("lib.arch", "local");
  console.log(
    "M5",
    beside.ok,
    beside.totals.rooms,
    beside.diagnostics.map((d) => d.code),
  );
  put("local/p.arch", 'plan "P" { import "../lib.arch": p p() }');
  const file = (root) => json(["describe", "local/p.arch", "--import-root", root]);
  compare("E_IMPORT_OUTSIDE_ROOT", await file("local"), await file("."));
  const split = 'plan "P" { import "lib.arch": p import "local/lib.arch": p as q p() }';
  compare("E_IMPORT_TOO_LARGE", await mod("large.arch"), await json(["describe", "-"], split));
  put("p.arch", plan);
  const stale = (hash) => json(["fix", "p.arch", "--dry-run", "--expected-hash", hash]);
  const old = await stale("0".repeat(64));
  compare("E_STALE_SOURCE", old, await stale(old.source_hash));
  compare("E_INPUT_TOO_LARGE", await json(["link", "-"], plan + " #" + " ".repeat(1048576)), await json(["link", "-"]));
  const render = (fmt, label, hide = "") => {
    const loader =
      'import {registerHooks} from "node:module";registerHooks({resolve(s,c,next){if(s===' +
      JSON.stringify(hide) +
      ')throw Object.assign(Error("optional module absent"),{code:"ERR_MODULE_NOT_FOUND"});return next(s,c)}})';
    const r = spawnSync(
      process.execPath,
      [
        "--import",
        "data:text/javascript," + encodeURIComponent(loader),
        binary,
        "compile",
        "-",
        "-f",
        fmt,
        "-o",
        "p." + fmt,
        "--json",
      ],
      { input: plan.replace(" }", ' label "' + label + '" }'), encoding: "utf8" },
    );
    assert.ok(r.stdout, r.stderr.slice(0, 160));
    return JSON.parse(r.stdout);
  };
  compare("E_PNG_DEPENDENCY", render("png", "A", "@resvg/resvg-js"), render("png", "A"));
  compare("W_CJK_FONT_MISSING", render("pdf", "室", "@chanmeng666/archlang-font-cjk"), render("svg", "室"));
  compare("W_GLYPH_UNSUPPORTED", render("pdf", "ก"), render("svg", "ก"));
  // The catalog offers local compile as an alternative to the hosted throttle.
  const { makeWorker } = await import("../packages/mcp-worker/src/app.ts");
  const worker = makeWorker({ resources: {}, viewerHtml: "", version: "0.0.0", renderVersion: "0.0.0" });
  const post = (success) =>
    worker.fetch(
      new Request("https://mcp.test/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: {} }),
      }),
      { RATE_MCP: { limit: async () => ({ success }) } },
      { waitUntil: () => {} },
    );
  const limited = await post(false);
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error.data.diagnostics[0].code, "E_RATE_LIMITED");
  assert.equal((await post(true)).status, 200);
  const local = await json(["compile", "-"]);
  console.log("E_RATE_LIMITED local fallback", local.ok);
  assert.equal(local.ok, true);
});
