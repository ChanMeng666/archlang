// Regression probes use the desired behavior as their oracle. A reproduced defect
// prints FAIL. Pass one or more IDs to run just those cases. See REPORT.md.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import MarkdownIt from "markdown-it";
import { decodePlanHashWeb } from "../dist/share.js";
import { cli, doc, plan, wall, sandbox } from "./cli.mjs";

const requested = new Set(process.argv.slice(2));
let checked = 0,
  failed = 0;
function finding(id, passes, evidence) {
  checked++;
  if (!passes) failed++;
  console.log(id, passes ? "PASS" : "FAIL", JSON.stringify(evidence));
}
const wanted = (id) => !requested.size || requested.has(id);

await sandbox(async ({ run, put, read, bytes, path, has, cwd, env }) => {
  if (wanted("H01")) {
    put("rename.arch", plan);
    const a = run("transform rename.arch --scale 2 --json -o");
    const b = run("validate p.arch --json --graph");
    const c = run("impact v.arch --set W=4000 --json --lock");
    const d = run("context --json --section");
    const codes = [a.code, b.code, c.code, d.code];
    finding("H01", codes.every((v) => v === 3) && read("rename.arch") === plan, {
      codes,
      target: a.json?.target,
      wrote: a.json?.wrote,
      after: read("rename.arch"),
      graph: b.json?.ok,
      hasGraph: !!b.json?.graph,
      impact: c.json?.ok,
      hasLock: !!c.json?.lock,
      contextChars: d.json?.context?.length,
    });
  }
  if (wanted("H02")) {
    const rows = ["--jsn", "--help"].map((f) => {
      const r = run("compile p.arch --json=brief -o " + f);
      return { f, exit: r.code, file: has(f), help: r.out.includes("Usage:"), err: r.err };
    });
    finding("H02", rows[0].exit === 3 && rows[1].help && !rows.some((r) => r.file), rows);
  }
  if (wanted("H03")) {
    const orig = Buffer.concat([Buffer.from(plan + " #"), Buffer.from([255])]);
    put("backup.arch", orig);
    const r = run("finish backup.arch --backup --json");
    const bak = has("backup.arch.bak") ? bytes("backup.arch.bak") : undefined;
    finding("H03", r.code === 0 ? bak?.equals(orig) : bytes("backup.arch").equals(orig), {
      exit: r.code,
      ok: r.json?.ok,
      wrote: r.json?.wrote,
      backup: r.json?.backup,
      before: orig.subarray(-2).toString("hex"),
      saved: bak?.subarray(-4).toString("hex"),
    });
  }
  if (wanted("H04")) {
    const r = run("batch b.arch --error-svg --json");
    const j = r.json,
      f = j.results[0];
    assert(f.diagnostics.some((d) => d.code === "E_PARSE" && d.severity === "error"));
    const card = has("b.svg") && read("b.svg").includes("E_PARSE");
    finding("H04", r.code === 2 && !j.ok && !f.ok && j.error_kind === "source" && f.error_kind === "source" && card, {
      exit: r.code,
      ok: j.ok,
      rowOk: f.ok,
      code: f.diagnostics[0].code,
      card,
      bytes: f.bytes,
      error_kind: j.error_kind,
      row_kind: f.error_kind,
    });
  }
  if (wanted("H05")) {
    const rows = ["--json -o -", "-f xyz"].map((args) => {
      const r = run("watch p.arch " + args, plan, { timeout: 2500 });
      return { args, exit: r.code, timeout: r.timeout, err: r.err };
    });
    finding(
      "H05",
      rows.every((r) => r.exit === 3 && !r.err.includes("watching")),
      rows,
    );
  }
  if (wanted("H06")) {
    const r = run("md d.md -o -");
    finding("H06", r.code === 0 && r.out.trim() === "![Floor plan 1](out-1.svg)" && has("out-1.svg"), {
      exit: r.code,
      out: r.out,
      err: r.err,
    });
  }
  if (wanted("H07")) {
    const r = run(["md", "d.md", "-o", "A B.md", "--json"]);
    const text = read("A B.md");
    const html = new MarkdownIt("commonmark").render(text);
    finding("H07", r.code === 0 && html.includes("<img ") && html.includes("A%20B-1.svg") && has("A B-1.svg"), {
      exit: r.code,
      text,
      html,
      file: has("A B-1.svg"),
    });
  }
  if (wanted("H08")) {
    // Node's spawn 'pipe' is a Unix socket on Linux. Use a real shell pipe for /dev/stdout.
    const rows = ["/dev/stdout", "/dev/fd/1"].map((target) => {
      const r = spawnSync(
        "/bin/bash",
        [
          "-o",
          "pipefail",
          "-c",
          '"$1" "$2" compile p.arch --json=brief -o "$3" | /bin/cat',
          "pipe",
          process.execPath,
          cli,
          target,
        ],
        { cwd, env, encoding: "utf8", timeout: 10000 },
      );
      return { target, exit: r.status, start: r.stdout.slice(0, 5), end: r.stdout.slice(-106), err: r.stderr };
    });
    finding(
      "H08",
      rows.every((r) => r.exit === 3 && !r.start),
      rows,
    );
  }
  if (wanted("H09")) {
    const rows = [
      "transform p.arch --scale 2",
      "finish p.arch",
      "fix v.arch --refactor inline-let:W",
      "repair p.arch",
      "new",
      "preview p.arch --ascii",
    ].map((cmd) => {
      const r = run(cmd + " --json -o -");
      return { cmd, exit: r.code, ok: r.json?.ok, wrote: r.json?.wrote, target: r.json?.target };
    });
    finding(
      "H09",
      rows.every((r) => r.exit === 3),
      rows,
    );
  }
  if (wanted("H10")) {
    const r = run("repair p.arch -o corrected.arch --json");
    const control = run("repair p.arch -o human.arch");
    assert(control.code === 0 && read("human.arch") === plan);
    finding("H10", r.code === 3 || (r.code === 0 && has("corrected.arch") && read("corrected.arch") === plan), {
      exit: r.code,
      ok: r.json?.ok,
      changed: r.json?.changed,
      file: has("corrected.arch"),
      err: r.err,
    });
  }
  if (wanted("H11")) {
    const rows = [];
    for (const n of [1048576, 1048577]) {
      const source = 'plan "P" {}'.padEnd(n, " ");
      const r = run("link - --json", source);
      const j = r.json;
      const payload = j?.playground?.split("#z=")[1]?.split("&")[0];
      const opened = payload && (await decodePlanHashWeb(payload));
      if (n === 1048576) assert(opened.ok && opened.source === source);
      rows.push({ n, exit: r.code, ok: j?.ok, bytes: j?.bytes, opens: opened?.ok, reason: opened?.code });
    }
    finding("H11", rows[1].exit !== 0 && !rows[1].ok, rows);
  }
  if (wanted("H12")) {
    const base = "describe p.arch --json --select quantities,walls";
    const rows = [];
    let cmd = base;
    for (let i = 0; i < 4; i++) {
      const r = run(cmd);
      rows.push({ cmd, exit: r.code, err: r.err });
      if (r.code === 0) break;
      const append = r.err.match(/add (--facts [\w,]+)/)?.[1];
      if (!append) break;
      cmd += " " + append;
    }
    const control = run(base + " --facts quantities,walls");
    assert(control.json?.quantities.floor_area_net_m2 === 12 && control.json.walls);
    finding("H12", rows.at(-1).exit === 0 || !rows.at(-1).err.includes("add --facts"), rows);
  }
  if (wanted("H13") || wanted("H14")) {
    // Run untouched bundles from a local package fixture with an unavailable PDF backend.
    // The PNG backend is available already. PATH contains only the local npm fixture.
    mkdirSync(path("dist"));
    mkdirSync(path("dist/assets"));
    copyFileSync("dist/assets/Roboto-Regular.ttf", path("dist/assets/Roboto-Regular.ttf"));
    for (const f of readdirSync("dist")) if (f.endsWith(".js")) copyFileSync("dist/" + f, path("dist/" + f));
    copyFileSync("package.json", path("package.json"));
    mkdirSync(path("node_modules/pdfkit"), { recursive: true });
    put("node_modules/pdfkit/package.json", '{"exports":"./missing.js"}');
    const invoke = (...args) =>
      spawnSync(process.execPath, ["dist/cli.js", "compile", "p.arch", "--json", "-f", "pdf", ...args], {
        cwd,
        env,
        encoding: "utf8",
        timeout: 10000,
      });
    if (wanted("H13")) {
      const r = invoke(),
        j = JSON.parse(r.stdout);
      assert(run("compile p.arch --json=brief -f pdf").code === 0);
      const png = spawnSync(
        process.execPath,
        ["dist/cli.js", "compile", "p.arch", "--json=brief", "-w", "100", "-f", "png"],
        { cwd, env, encoding: "utf8", timeout: 10000 },
      );
      assert(png.status === 0);
      finding("H13", r.status === 1 && j.fix?.includes("npm install pdfkit"), { exit: r.status, ...j });
    }
    if (wanted("H14")) {
      const r = invoke("--install");
      let valid = false;
      try {
        valid = JSON.parse(r.stdout).error_kind === "environment";
      } catch {}
      finding("H14", r.status === 1 && valid, { exit: r.status, out: r.stdout, err: r.stderr });
    }
  }
  if (wanted("H15")) {
    const r = run("compile - --from-json --json --error-svg -o schema.svg", '{"rooms":1}');
    finding("H15", r.code === 2 && has("schema.svg") && read("schema.svg").includes("E_JSON_SCHEMA"), {
      exit: r.code,
      ok: r.json?.ok,
      diag: r.json?.diagnostics[0].message,
      code: r.json?.diagnostics[0].code,
      file: has("schema.svg"),
    });
  }
  if (wanted("H16")) {
    const a = run("compile - --width 1e309 -o -");
    const b = run("preview - --ascii --cols bad --json");
    const c = run("compile - -w -1 -o -");
    const d = run("preview p.arch -o odd.png --scale bad -w 120 --json");
    const e = run("batch p.arch --jobs bad -o incorrect --json");
    const f = run("batch p.arch --jobs=0.5 -o fractional --json");
    finding(
      "H16",
      [a, b, c, d, e, f].every((r) => r.code === 3),
      {
        exits: [a.code, b.code, c.code, d.code, e.code, f.code],
        scale: d.json?.scale,
        png: has("odd.png"),
        batch: [has("incorrect/p.svg"), has("fractional/p.svg")],
        svg: a.out.split("\n")[0],
        preview: b.json,
        negative: c.out.split("\n")[0],
      },
    );
  }
  if (wanted("H17")) {
    const r = run("preview - --ascii --cols 20 --charset ascci --json", wall);
    finding("H17", r.code === 3, { exit: r.code, ok: r.json?.ok, firstRow: r.json?.ascii?.split("\n")[0] });
  }
  if (wanted("H18")) {
    const a = run("complete - --at -1", 'plan "P" {}');
    const r = run("complete - --at 0.5 --json", 'plan "P" {}');
    finding("H18", r.code === 3, { negative: a.err, exit: r.code, ok: r.json?.ok, count: r.json?.items?.length });
  }
  if (wanted("H19")) {
    const r = run("reroll - --write --json", "?");
    const f = run("fmt - --write --json");
    finding("H19", r.code === 3 && f.code === 3, {
      reroll: r.code,
      keys: Object.keys(r.json ?? {}),
      suggestions: r.json?.suggestions,
      fmt: f.code,
      fmtKeys: Object.keys(f.json ?? {}),
    });
  }
  if (wanted("H20")) {
    const r = run("watch p.arch --quiet --json", plan, { timeout: 2500 });
    finding("H20", r.timeout && r.json?.ok && !r.err, { timeout: r.timeout, ok: r.json?.ok, err: r.err });
  }
  if (wanted("H21")) {
    const r = run("preview - -f png --json");
    const advertised = doc
      .split("## Output formats")[1]
      .split("| Format")[0]
      .split("\n")
      .some((line) => line.includes("-f <format>") && line.includes("preview"));
    finding("H21", !advertised || r.code === 0, { advertised, exit: r.code, err: r.err });
  }
  if (wanted("H22")) {
    const r = run("batch p.arch -o a.txt --json");
    const file = r.json.results[0].output;
    const infer = doc.split("### `archlang batch`")[1].split("**Examples**")[0].includes("default: the -o extension");
    finding("H22", !infer || r.json.results[0].format === "txt", {
      infer,
      exit: r.code,
      format: r.json.results[0].format,
      path: file.slice(cwd.length + 1),
      start: read(file).slice(0, 5),
    });
  }
  if (wanted("H23")) {
    const r = run("impact - --against - --json");
    finding("H23", r.code === 3, { exit: r.code, kind: r.json?.error_kind, first: r.json?.diagnostics?.[0]?.message });
  }
  if (wanted("H24")) {
    const r = run("comple");
    finding("H24", r.code === 3 && /usage:/i.test(r.err), { exit: r.code, err: r.err });
  }
  if (wanted("H25")) {
    const bad = run("validate b.arch --json");
    assert(bad.code === 2 && bad.json.diagnostics.some((d) => d.code === "E_PARSE"));
    put("first.arch", plan);
    const results = [
      "validate p.arch b.arch --json",
      "compile p.arch b.arch --json=brief",
      "describe p.arch b.arch --json",
      "fmt first.arch b.arch --write --json",
    ].map((cmd) => {
      const r = run(cmd);
      return {
        cmd,
        exit: r.code,
        ok: r.json?.ok,
        diagnostics: r.json?.diagnostics?.map((d) => d.code),
        bytes: r.json?.bytes,
      };
    });
    finding("H25", results.every((r) => r.exit === 3) && read("first.arch") === plan && read("b.arch") === "?", {
      results,
      after: read("first.arch"),
      second: read("b.arch"),
      control: bad.code,
    });
  }
});
if (!checked) throw Error("Unknown case");
console.log({ checked, failed });
if (failed) process.exitCode = 1;
