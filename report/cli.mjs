// Real CLI, including file fan-out and the stdout / stderr split.
import { compile, renderPngFromSvg } from "../dist/index.js";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const cwd = mkdtempSync(fileURLToPath(new URL("./hunt-", import.meta.url)));
const base = 'plan "P" { paper A4 room at (0,0) size 4000x3000 }';
const owl = 'plan "P" { paper A4 room at (0,0) size 4000x3000 label "🦉" }';
const levels =
  'plan "P" { paper A4 level 7 { room at (0,0) size 4000x3000 label "🦉" } level 2 { room at (0,0) size 4000x3000 label "🦉" } }';
const tall =
  'plan "P" { paper A4 scale 1:10 level 1 { room at (0,0) size 1000x1000 } level 2 { room at (0,0) size 1000x300000 } }';
function png(data) {
  assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}
function run(input, cmd) {
  const args = cmd.split(" ");
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, input, timeout: 15000, maxBuffer: 4096000 });
  if (r.error) throw r.error;
  const err = r.stderr.toString().trim();
  let reply = r.stdout[0] === 137 ? png(r.stdout) : r.stdout.toString().trim();
  if (r.stdout[0] === 123) reply = JSON.parse(reply);
  console.log(cmd, "exit", r.status, JSON.stringify(reply).slice(0, 740), "stderr", JSON.stringify(err.slice(0, 230)));
  return reply;
}
try {
  for (const flags of [
    "--width bad",
    "--width -1",
    "--width 0",
    "--scale bad",
    "--scale 0",
    "--scale -1",
    "--width 10 --scale 0.01",
    "--width 1e80",
    "--width 1 --scale 320",
  ]) {
    run(base, "compile - -f png " + flags + (flags.endsWith(" 320") ? " -o -" : " --json=brief"));
  }
  const command = "compile - -f png --json=brief ";
  const fail = run(tall, command + "--width 50000");
  const width = fail.error.match(/--width \d+/)[0];
  if (width === "--width 4000") run(tall, command + width); // Do not repeat a future large but valid suggestion automatically.
  run(tall, command + "--width 256");
  run(owl, "compile - -f png -w 320 -o -");
  run(owl, "preview - -w 320 -o -");
  run(owl, "preview - --review -w 320 -o -");
  run(owl, "preview - --review -w 320 -o card.png --json");
  writeFileSync(join(cwd, "owl.arch"), owl);
  for (const f of ["pdf", "png"]) {
    run("", "batch owl.arch -f " + f + " -w 320");
    run("", "batch owl.arch -f " + f + " -w 320 --json");
    const all = run(levels, "compile - -o floor." + f + " -w 320 --json=brief");
    assert.deepEqual(
      all.pages.map((p) => p.level),
      [2, 7],
    );
    for (const n of [2, 7]) {
      const buf = readFileSync(join(cwd, "floor.L" + n + "." + f));
      if (f === "png") assert.deepEqual(png(buf), [320, 226]);
      else assert.equal(buf.toString("latin1").match(/\/Type \/Page\b/g).length, 1);
    }
    run(levels, "compile - -f " + f + " -w 320 --level 7 --json=brief");
    run(levels.replace('label "🦉"', 'label "A"'), "compile - -f " + f + " -w 320 --json=brief");
  }
  run(levels, command + "-w 320 --combine-levels");
  const missing = 'plan "P" { import "🦉.arch" as foo }';
  const card = compile(missing, { onError: "svg" });
  assert.ok(card.svg.includes("🦉"));
  const diagnosticCodes = [];
  const direct = await renderPngFromSvg(card.svg, { onDiagnostic: (d) => diagnosticCodes.push(d.code) });
  console.log("error card via SVG", png(Buffer.from(direct)), diagnosticCodes);
  const response = run(missing, "compile - -f png --error-svg --json=brief");
  console.log(
    "CLI error card diagnostics",
    response.diagnostics.map((d) => d.code),
  );
  run('plan "P" { bad }', "compile - -f png -w 320 --error-svg -o -");
  const many = (n) =>
    'plan "层" { paper A4 ' +
    Array.from({ length: n }, (_, i) => "level " + (n - i) + " { room at (0,0) size 1500x1200 }").join(" ") +
    " }";
  assert.equal(run(many(24), command + "-w 480 --combine-levels").combined.levels.length, 24);
  run(many(25), command + "-w 480 --combine-levels");
  console.log("files", readdirSync(cwd));
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
