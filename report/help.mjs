// Run from the repository root, with node --import tsx. No shell execution.
import { cli } from "./cli.mjs";
import { isolated } from "./temporary.mjs";
import { read, scan } from "./docs.mjs";
import { writeFileSync as put, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const binary = resolve("dist/cli.js");
const docs = read("docs/cli-reference.md");
const edit = [...scan()].find((x) => x.file === "docs/from-an-image.md" && x.info === "arch").body;
const manifest = JSON.parse((await cli(["manifest", "--json"])).out);
const plan =
  'plan "P" { let W = 4000 room id=hall at (0,0) size W x 4000 room id=kitchen at (4000,0) size 3000x4000 room id=bath at (7000,0) size 3000x4000 walls from rooms exterior 200 partition 100 door on hall.left at center width 900 swing outward opening between hall and kitchen at center width 900 opening between kitchen and bath at center width 900 }';
const house = 'plan "P" { level 1 { room at (0,0) size 3000x3000 } level 2 { room at (0,0) size 3000x3000 } }';
const shell =
  'plan "P" { wall id=shell exterior thickness 200 { (0,0) (8000,0) } door id=entry on shell at 1000 width 900 window id=w1 on shell at 3000 width 1200 window id=w2 on shell at 6000 width 1200 }';
const clean =
  'plan "P" { room id=a at (0,0) size 4000x4000 walls from rooms exterior 200 partition 100 door on a.left at center width 900 swing outward }';
const json = JSON.stringify({
  id: "p",
  floors: [{ id: "f", level: 0, walls: [{ id: "w", start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, thickness: 10 }] }],
});
async function watch(args) {
  const p = spawn(process.execPath, [binary, ...args], { stdio: "ignore" });
  const timeout = setTimeout(() => p.kill(), 10000);
  const done = setInterval(() => {
    if (existsSync("plan.svg")) p.kill();
  }, 100);
  await new Promise((resolve) => p.on("close", resolve));
  clearTimeout(timeout);
  clearInterval(done);
  return { status: existsSync("plan.svg") ? 0 : 1, out: "", err: "" };
}
const top = await cli(["--help"]);
assert.equal(top.status, 0);
const normalize = (s) =>
  s.replaceAll("\\|", "|").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replace(/\s+/g, " ").trim();
let n = 0,
  help = 1,
  flags = 0;
for (const c of manifest.commands) {
  const h = await cli([c.name, "--help"]);
  assert.equal(h.status, 0);
  help++;
  for (const alias of c.aliases ?? []) {
    const a = await cli([alias, "--help"]);
    help++;
    assert.equal(a.out, h.out);
  }
  const section = normalize(docs.split("### `archlang " + c.name + "`")[1].split("### `archlang ")[0]);
  const helpText = normalize(h.out);
  for (const field of [c.summary, c.input, c.output]) {
    if (!section.includes(normalize(field)) || !helpText.includes(normalize(field)))
      console.log("review prose", c.name, field.slice(0, 70));
  }
  for (const flag of c.flags) {
    flags++;
    const signature = flag.flag + (flag.alias ? ", " + flag.alias : "") + (flag.arg ? " " + flag.arg : "");
    for (const field of [signature, flag.description]) {
      if (!section.includes(normalize(field)) || !helpText.includes(normalize(field)))
        console.log("review flag", c.name, field.slice(0, 100));
    }
  }
  for (const { cmd } of c.examples) {
    assert.ok(h.out.includes("$ " + cmd) && docs.includes("$ " + cmd), cmd);
    n++;
    await isolated(async () => {
      let src = cmd.includes("--lock shell")
        ? shell
        : cmd.includes("inline-let")
          ? plan.replace("let W =", "let WALL = 200 let W =").replace("exterior 200", "exterior WALL")
          : c.name === "finish" || cmd.includes("--strict")
            ? clean
            : plan;
      if (cmd.includes("extract-let:")) src = 'plan "P" {\n  wall id=w exterior thickness 200 { (0,0) (4000,0) }\n}';
      if (cmd.includes("relative-room:"))
        src =
          'plan "P" {\n  room id=a at (0,0) size 4000x4000\n  room id=kitchen at (4000,0) size 4000x4000 uses storage\n  walls from rooms exterior 200 partition 100\n  door on a.left at center width 1000 swing outward\n  opening between a and kitchen at center width 1000\n  window on kitchen.top width 1200\n}';
      if (cmd.includes("--backup") && c.name === "fix") src = shell.replace("on shell at 3000", "at (3000,600)");
      if (c.name === "reroll")
        src =
          'plan "P" {\n' +
          Array.from({ length: 5 }, (_, i) => "column at (" + i * 1000 + ",0) size 300x300").join("\n") +
          "\n}";
      if (!["new", "import"].includes(c.name)) put("plan.arch", src);
      mkdirSync("plans");
      for (const f of ["a", "b", "c", "plans/a", "plans/b", "attic", "new"]) put(f + ".arch", src);
      put("house.arch", house);
      put("museum.arch", 'plan "P" { zone west {room at (0,0) size 3000x3000} }');
      put("old.arch", c.name === "edit" ? edit : src);
      for (const f of ["README.md", "doc.md"]) put(f, "\x60\x60\x60arch\n" + clean + "\n\x60\x60\x60\n");
      put("brief.json", '{"rooms":3}');
      put("rooms.json", '{"hall":["kitchen"],"kitchen":["bath"]}');
      for (const f of ["plan.openplan.json", "scan-openplan3d.json"]) put(f, json);
      const sha = createHash("sha256")
        .update(c.name === "edit" ? edit : src)
        .digest("hex");
      const args = cmd
        .replace(/^archlang /, "")
        .replace(/ < plan.arch| > takeoff.csv/, "")
        .replace(/<(sha256|source_hash)>/, sha)
        .replaceAll('"', "")
        .replace("plans/*.arch", "plans/a.arch plans/b.arch")
        .split(" ");
      // Renderer must already be present. Never trigger optional installs.
      if (args.includes("--install")) {
        await import("@resvg/resvg-js");
        args.splice(args.indexOf("--install"), 1);
      }
      const result = c.name === "watch" ? await watch(args) : await cli(args, src);
      let detail = result.err.slice(0, 100);
      if (args.some((x) => x.startsWith("--json"))) {
        try {
          const o = JSON.parse(result.out);
          if (result.status)
            detail = [o.message, o.error, o.reason, o.summary, o.diagnostics?.[0]?.message]
              .filter(Boolean)
              .join(" ")
              .slice(0, 140);
          if (cmd === "archlang compile plan.arch --json") assert.equal(o.written, false);
          if (cmd.includes("--json=brief")) assert.ok(!("summary" in o));
          if (cmd.includes("--backup")) assert.ok(existsSync("plan.arch.bak"));
          if (c.name === "new") assert.ok(o.template);
          if (c.name === "doctor") detail = Object.keys(o).join(",");
        } catch (e) {
          console.log("JSON review", cmd, e.message.slice(0, 130));
          process.exitCode = 1;
        }
      }
      if (result.status !== (cmd.includes("accessibility-advisory --strict") ? 2 : 0)) process.exitCode = 1;
      if (result.status || process.argv.includes("--all")) console.log(n, result.status, cmd, detail);
    });
  }
}
console.log({ help, flags, n });
await isolated(async () => {
  for (const c of ["batch", "md"]) {
    const result = await cli([c, "-", "--json"], c === "md" ? "\x60\x60\x60arch\n" + clean + "\n\x60\x60\x60" : clean);
    console.log(c, "stdin", result.status);
  }
});
