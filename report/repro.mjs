// Print the observed values. No network calls: even links returned by a tool are only parsed locally.
import assert from "node:assert/strict";
import { decodePlanHashWeb } from "../dist/share.js";
import { cli, cliJson, hosted, payload, post, request, withStdio } from "./local.mjs";

const log = (name, data) => console.log(name, JSON.stringify(data));
const diagnostics = (r) => r.diagnostics.map((d) => [d.code, d.severity]);
const showLint = (r) => ({ ok: r.ok, codes: r.diagnostics.map((d) => d.code) });
const cases = {
  async lint(stdio) {
    const source = 'plan "p" { theme Rendered furniture grand_pianno at (0,0) size 1500x1500 }';
    log("stdio", showLint(await stdio("lint", { source })));
    log("worker", showLint(await hosted("lint", { source })));
    log("CLI", showLint(cliJson("lint", source)));
    log("/check", showLint(await (await post("/check", source, "text/plain")).json()));
    const corrected = source.replace("Rendered", "rendered").replace("pianno", "piano");
    log("CLI after both spelling changes", showLint(cliJson("lint", corrected)));
  },

  async strict(stdio) {
    const source = 'plan "p" { room at (0,0) size 3000x3000 room at (1,1) size 3000x3000 room at (0,0) size 0x1 }';
    const args = { source, strict: true };
    log("stdio compile", diagnostics(await stdio("compile", args)));
    log("worker compile", diagnostics(await hosted("compile", args)));
    log("worker validate", diagnostics(await hosted("validate", args)));
    log("CLI compile", diagnostics(cliJson("compile", source, "--strict")));
    log("CLI without strict", diagnostics(cliJson("compile", source)));
  },

  async flags(stdio) {
    const source = 'plan "p" {room at (0,0) size 3000x4000}';
    const model = JSON.parse(cli("compile", source, "-f", "json", "-o", "-").out);
    for (const [args, flags] of [
      [{ accessible: true }, ["--accessible"]],
      [{ overlay: "circulation" }, ["--overlay", "circulation"]],
      [{ overlays: ["headroom", "woflv"] }, ["--overlay", "headroom,woflv"]],
      [{ annotate: true }, ["--annotate"]],
    ]) {
      const c = cli("compile", source, "-f", "json", "--json", ...flags);
      log("options", args);
      log("CLI", { exit: c.status, stderr: c.err.split("\n")[0] });
      for (const [where, call] of [
        ["stdio", stdio],
        ["worker", hosted],
      ]) {
        const r = await call("compile", { source, format: "json", ...args });
        log(where, {
          ...showLint(r),
          output: "output" in r,
          matchesPlainCli: JSON.stringify(r.output) === JSON.stringify(model),
          error_kind: r.error_kind,
        });
      }
    }
  },

  async limit(stdio) {
    for (const bytes of [1048576, 1048577]) {
      const source = 'plan "p" {}'.padEnd(bytes);
      const links = await stdio("link", { source });
      const fromCli = cliJson("link", source);
      const opened = {};
      for (const key of ["playground", "embed"]) {
        const fragment = new URL(links[key]).hash.slice(1);
        const z = new URLSearchParams(fragment).get("z");
        const decoded = await decodePlanHashWeb(z);
        opened[key] = decoded.ok ? { ok: true, exact: decoded.source === source } : decoded;
      }
      log("link", { bytes, ok: links.ok, compressed: links.bytes, cliOk: fromCli.ok, opened });
    }
  },

  async imports(stdio) {
    const source = 'plan "p" { import "lib/bathrooms.arch": bathroom }';
    const c = cliJson("link", source);
    log("CLI", { ok: c.ok, bytes: c.bytes });
    log("worker compile", showLint(await hosted("compile", { source })));
    for (const [where, call] of [
      ["stdio", stdio],
      ["worker", hosted],
    ]) {
      const r = await call("link", { source });
      log(where, {
        ok: r.ok,
        errors: r.errors,
        bytes: r.bytes,
        sameURLs: r.playground === c.playground && r.embed === c.embed,
      });
    }
    log("CLI missing module", cliJson("link", source.replace("bathrooms", "missing")).ok);
  },

  async bom() {
    const source = '\uFEFFplan "宅" { ? }';
    function first(r) {
      const { code, span } = r.diagnostics[0];
      return { code, span, text: source.slice(...span) };
    }
    log("plain", first(await (await post("/check", source, "text/plain")).json()));
    log("JSON", first(await (await post("/check", JSON.stringify({ source }))).json()));
    log("CLI", first(cliJson("lint", source)));
  },

  async profile() {
    for (const profile of [{}, { toString: 0 }]) {
      const r = await post("/check", JSON.stringify({ source: 'plan "p" {}', profile }));
      log("profile", { profile, status: r.status, body: await r.json() });
    }
  },

  async media() {
    const source = 'plan "p" {}';
    const c = cliJson("lint", source);
    log("CLI", showLint(c));
    for (const type of ["text/plain", "application/json-patch+json", "application/json; charset=utf-8"]) {
      const body = type.includes(";") ? JSON.stringify({ source }) : source;
      const r = await post("/check", body, type);
      const json = await r.json();
      log(type, { status: r.status, ...(r.ok ? showLint(json) : json) });
    }
  },

  async level() {
    for (const level of [999999999999999, 1000000000000000]) {
      const source = 'plan "p" { level 0 {} level ' + level + " {room at (0,0) size 3000x4000} }";
      const link = await hosted("link", { source });
      const z = new URL(link.dxf.url).pathname.split("/").at(-1);
      const dxf = await request("/dxf/L" + level + "/" + z);
      const c = cli("compile", source, "-f", "dxf", "--level", String(level), "-o", "-");
      assert.equal(c.status, 0);
      log("DXF", {
        levels: link.dxf.levels,
        status: dxf.status,
        cliExit: c.status,
        cliBytes: Buffer.byteLength(c.out),
        ...(dxf.ok ? { sameBytes: (await dxf.text()) === c.out } : { body: await dxf.json() }),
      });
    }
  },

  async conditional() {
    for (const route of ["/svg/", "/dxf/"]) {
      for (const [input, z] of [
        ["invalid", "a"],
        ["syntax", payload("?")],
        ["too long", payload(" ".repeat(65537))],
        ["valid", payload('plan "p" {}')],
      ]) {
        const path = route + z;
        const plain = await request(path);
        const cond = await request(path, { headers: { "If-None-Match": "*" } });
        log(route, { input, plain: plain.status, conditional: cond.status });
        await plain.arrayBuffer();
        await cond.arrayBuffer();
      }
    }
    const path = "/dxf/L2/" + payload('plan "p" { level 1 {} }');
    log("missing level", {
      plain: (await request(path)).status,
      conditional: (await request(path, { headers: { "If-None-Match": "*" } })).status,
    });
  },

  async head() {
    for (const route of ["/svg/", "/dxf/"]) {
      for (const z of ["a", payload("?"), payload('plan "p" {}')]) {
        const r = await request(route + z, { method: "HEAD" });
        const buf = await r.arrayBuffer();
        log(route, {
          status: r.status,
          bytes: buf.byteLength,
          ...(z === "a" && buf.byteLength ? { body: JSON.parse(new TextDecoder().decode(buf)) } : {}),
        });
      }
    }
  },
};
const selected = process.argv.slice(2);
await withStdio(async (stdio) => {
  for (const name of selected.length ? selected : Object.keys(cases)) {
    assert(Object.hasOwn(cases, name), "Unknown case " + name);
    console.log("\n" + name);
    await cases[name](stdio);
  }
});
