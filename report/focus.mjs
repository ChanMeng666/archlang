import { api, cli, roots } from "./pair.mjs";
import { mkdtempSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
const scratch = mkdtempSync((process.env.OUT || tmpdir()) + "/focus-");
const plan = (body) => 'plan "P" { ' + body + " }";
const hall = "room at (0,0) size 2000x2000 uses hall";
const bed = "room at (2000,0) size 3000x2000 uses bedroom";
const extra = "room at (5000,0) size 2000x2000 uses storage";
const wall = "wall id=w exterior thickness 200 { (0,0) (5000,0) }";
const expected =
  'expect W_ROOM_TOO_SMALL reason "Store" room id=a at (0,0) size 1500x2000 walls from rooms exterior 100 partition 100 door on a.bottom at center width 800';
for (const i of [0, 1]) {
  const b = api[i];
  async function run(name, src, args) {
    const r = await cli(i, src, args);
    if (process.env.REAL) {
      const p = spawnSync(process.execPath, [roots[i] + "/dist/cli.js", ...args], { input: src, encoding: "utf8" });
      if (p.status !== r.code || p.stdout !== r.out) throw Error(name + " cli mismatch");
    }
    const j = r.json ?? {};
    console.log(
      name,
      i,
      r.code,
      JSON.stringify({
        ok: j.ok,
        hidden: j.hidden_expected,
        diags: j.diagnostics?.map((d) => d.code),
        feedback: j.intent?.feedback ?? j.feedback,
        changed: j.changed,
        formatted: j.formatted,
        refusal: j.refusal,
        err: r.err || undefined,
      }),
    );
  }
  for (const [name, body, brief] of [
    ["over", [hall, bed, extra].join(" "), { rooms: 1 }],
    ["minusOne", [hall, bed].join(" "), { rooms: 1 }],
    ["limit", bed, { roomsInclude: [{ concept: "bedroom", count: { min: 0, max: 0 } }] }],
    ["zero", hall, { roomsInclude: [{ concept: "bedroom", count: { max: 0 } }] }],
    ["noRoom", bed, { roomsInclude: [{ concept: "bedroom", count: { min: 2 } }] }],
  ]) {
    const file = scratch + "/" + name + ".json";
    writeFileSync(file, JSON.stringify(brief));
    const src = plan(body);
    const result = b.validateIntent(src, brief);
    console.log(
      name,
      i,
      result.assertions[0].excessRooms,
      b.feedbackForResult(result),
      b.feedbackForResult(JSON.parse(JSON.stringify(result))),
    );
    await run(name, src, ["validate", "-", "--intent", file, "--feedback", "--json"]);
  }
  for (const kind of ["window", "opening", "door"]) {
    const src = plan(wall + " " + kind + " at (2000,0) width 800 wall bad");
    console.log(
      kind,
      i,
      b.lint(src).map((d) => d.message),
      b.lintAfterCompile?.(src).map((d) => d.code),
    );
    await run(kind, src, ["lint", "-", "--strict", "--json"]);
  }
  const arc =
    "wall exterior thickness 200 { (1800,-2400) arc (-1800,-2400) radius 3000 cw major } room id=r at (3000,-1500) size 3000x3000 door at (3000,0) width 1200 swing into r furniture chair at (3700,0) size 300x300";
  for (const cmd of ["lint", "validate", "compile"]) {
    await run("arc " + cmd, plan(arc), [cmd, "-", "--json", "--strict"]);
    for (const hide of [false, true])
      await run(cmd + " hide=" + hide, plan(expected), [
        cmd,
        "-",
        "--json",
        "--strict",
        ...(hide ? ["--hide-expected"] : []),
      ]);
  }
  await run("crlf", 'plan "P" {\r\n' + bed + "\r\n}\r\n", ["fmt", "-", "--json"]);
  await run("cr", 'plan "A' + String.fromCharCode(92, 13) + 'B" {\r' + bed + "\r}\r", ["fmt", "-", "--json"]);
}
