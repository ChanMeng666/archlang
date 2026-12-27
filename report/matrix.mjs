// Cross-check the reference, all help screens and real invocations. Each assertion is about
// an observable effect, a documented field, an independently computed value or a file.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { cli } from "./cli.mjs";
import { readFileSync, mkdirSync, symlinkSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { aliases, doc, house, md, plan, sandbox, sha, variable, verbs, wall } from "./cli.mjs";

const eq = assert.deepEqual;
const flags = (body) => Array.from(body.matchAll(/^\| .(--[\w-]+)(?:, (-[\w-]+))?/gm), (m) => [m[1], m[2]]);
const declared = new Map();
for (const part of doc.split(/^### .archlang /m).slice(1)) declared.set(part.split(/\W/)[0], flags(part));
const globalFlags = flags(doc.split("## Global flags")[1].split("## Commands")[0]);
const planned = new Set(verbs.flatMap((v) => declared.get(v).map(([name]) => v + " " + name)));
const seen = new Set();
const version = JSON.parse(readFileSync("package.json")).version;

await sandbox(async ({ run, put, read, bytes, path, has, cwd, env }) => {
  function call(cmd, status = 0, input = plan, opts) {
    const args = Array.isArray(cmd) ? cmd : cmd.split(" ");
    const v = aliases[args[0]] || args[0];
    for (const [f, a] of declared.get(v) || [])
      if (args.some((arg) => arg === f || arg.startsWith(f + "=") || arg === a)) seen.add(v + " " + f);
    const r = run(args, input, opts);
    assert.equal(r.code, status, cmd + " " + r.signal + " " + r.err.slice(0, 220) + " " + r.out.slice(0, 220));
    return r;
  }
  function json(cmd, status = 0, input) {
    const r = call(cmd, status, input);
    assert(r.json && !Array.isArray(r.json), cmd + " did not give one JSON object");
    return r.json;
  }
  const m = json("manifest --json");
  eq(m.version, version);
  eq(new Set(m.commands.map((c) => c.name)), new Set(verbs));
  eq(
    m.globalFlags.map((f) => [f.flag, f.alias]),
    globalFlags,
  );
  eq(Object.keys(m.exitCodes), ["0", "1", "2", "3", "4"]);
  eq(call("--version").out.trim(), version);
  eq(call("-V").out.trim(), version);
  const top = call("--help").out;
  const none = call([], 3);
  assert(!none.out && none.err.includes("missing command"));
  for (const [v, entries] of declared) {
    const c = m.commands.find((c) => c.name === v);
    assert(top.includes(v));
    eq(
      c.flags.map((f) => [f.flag, f.alias]),
      entries,
    );
    const { out, err } = call(v + " --help");
    assert(!err && out.includes("Examples:") && out.includes("4 stale source"));
    const table = out.split("Flags:")[1].split("Examples:")[0];
    for (const option of entries.flat().filter(Boolean)) assert(table.includes(option), v + " " + option);
    if (entries.some(([name]) => name === "--import-root"))
      assert(call(v + " --import-root p.arch", 3).err.includes("not a directory"));
    const typo = call(v + " --jsn", 3);
    assert(!typo.out && typo.err.includes("--json") && typo.err.includes("usage:"));
    if (v !== "compile") call(v + " --json=brief", 3);
  }
  for (const [a, v] of Object.entries(aliases)) assert(call(a + " -h").out.includes("archlang " + v));
  eq(json("capabilities --json").version, version);
  for (const cmd of [
    "compile p.arch --combine-levels -f txt",
    "compile h.arch --combine-levels -o {level}.svg",
    "compile h.arch --combine-levels --view axon",
    "compile h.arch --view iso --overlay headroom",
    "compile p.arch --view iso -f json",
    "compile p.arch --view iso -f txt",
    "compile p.arch -f png --annotate",
    "compile p.arch --theme made-up",
    "compile p.arch --level 0",
    "compile h.arch -o -",
    "compile p.arch --strict --level=2",
    "compile p.arch -o {level}.svg",
    "batch p.arch -o -",
    "batch p.arch p.arch",
    "batch p.arch --theme mono -f dxf",
    "batch p.arch --annotate -f pdf",
    "md d.md -o - --json",
    "md d.md --in-place -o out.md",
    "markdown d.md --annotate -f png",
    "preview p.arch --json -o -",
    "preview p.arch --ascii --view iso",
    "preview p.arch --ascii --theme mono",
    ...["--ascii", "--overlay woflv", "--theme mono", "--combine-levels", "--view axon"].map(
      (c) => "preview p.arch --review " + c,
    ),
    "watch -",
    "watch p.arch -f pdf --annotate",
    "watch p.arch -f txt --theme dark",
    "score p.arch --brief i.json --taste generic",
    "score p.arch",
    "validate - --stage unknown",
    "describe - --select quantities",
    "describe - --waste 1",
    "describe - --room xyz",
    "takeoff - --waste -0.001",
    "takeoff - --waste=100.001",
    "takeoff - --json -f md",
    "lint --rules p.arch",
    "lint --rules --strict",
    "lint --severity fatal -",
    "lint - --code E_WHAT",
    "complete - --at -1",
    "complete -",
    "fmt - --expected-hash bad",
    "fix p.arch --unsafe --refactor inline-let:W",
    "finish - --only unknown",
    "reroll - --expected-hash bad",
    "edit -",
    "edit v.arch --room r --room s",
    "transform - --scale 0.009",
    "transform - --scale 100.001",
    "transform - --scale 1.000000000",
    "transform - --scale 2 --scale 3",
    "impact - --against p.arch --set W=12",
    "impact -",
    "diff - -",
    "context --for door --level full",
    "context --section cli --level starter",
    "context --section constructor",
    "new --list --template remodel",
    "new --list --force",
    "import - --from openplan3d --json -o -",
    "import - --from xyz",
  ])
    call(cmd, 3);
  eq(json("compile missing.arch --json", 1).error_kind, "environment");
  symlinkSync("p.arch", path("alias.svg"));
  eq(json("compile p.arch --json -o alias.svg", 1).error_kind, "environment");
  eq(read("p.arch"), plan);
  const a11y = " --accessible --acc-id-prefix q --annotate --width 320 --theme dark --overlay headroom --overlay woflv";
  function svg(s) {
    for (const text of [
      'width="320"',
      'aria-labelledby="q-title q-desc"',
      "#1e2127",
      "data-span=",
      'role="button"',
      'data-arch-id="r"',
    ])
      assert(s.includes(text), text);
  }
  svg(call("compile - -o -" + a11y).out);
  const gable = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8");
  const dxf = call("compile - -f dxf --overlay headroom --overlay woflv -o -", 0, gable).out;
  assert(dxf.includes("A-CLNG-HGHT") && dxf.includes("A-AREA-WOFL"));
  const comp = json("compile h.arch --json -o sheets/p{level}.svg --import-root .");
  eq(
    comp.outputs.map((f) => f.split("/").pop()),
    ["p-1.svg", "p2.svg"],
  );
  for (const row of comp.pages) eq(bytes(row.output).length, row.bytes);
  const combined = json("compile h.arch --combine-levels --json --accessible -o all.svg");
  eq(
    combined.combined.levels.map((l) => l.level),
    [-1, 2],
  );
  assert(read("all.svg").includes('role="group"'));
  for (const k of [24, 25]) {
    const levels = Array.from({ length: k }, (_, i) => "level " + i + " { room at (0,0) size 1000x1000 }");
    const r = call(
      "compile - --combine-levels --json=brief",
      k === 24 ? 0 : 3,
      'plan "P" {\n' + levels.join("\n") + "\n}",
    );
    if (k === 24) eq(r.json.combined.levels.length, 24);
    else assert(r.err.includes("24"));
  }
  const model = { plan: "P", rooms: [{ id: "r", x: 0, y: 0, width: 3000, height: 4000, room_type: "Room" }] };
  put("p.json", JSON.stringify(model));
  eq(json("compile p.json --from-json --json").summary.rooms[0].area_m2, 12);
  eq(call("compile p.arch -f json -o -").json.rooms[0].width, 3000);
  assert(call("compile p.arch -f pdf -o - --install").out.startsWith("%PDF-"));
  const png = call("compile p.arch -w 180 -s 2 -f png -o - --install").bytes;
  eq(png.readUInt32BE(16), 360);
  for (const v of ["iso", "axon"]) {
    const r = call("compile h.arch --view " + v + " --json");
    assert(r.err.includes("deprecated") && r.json.bytes > 0 && !r.json.pages);
    eq(call("compile h.arch --view " + v + " -q --json").err, "");
  }
  eq(json("compile b.arch --error-svg --json -o card.svg", 2).error_kind, "source");
  assert(read("card.svg").includes("E_PARSE"));
  eq(json("compile p.arch --fail-on-warning --json -o rejected.svg", 2).ok, false);
  assert(!has("rejected.svg"));
  eq(json("batch p.arch v.arch --jobs 1 -o out --json --quiet --import-root ." + a11y).results.length, 2);
  svg(read("out/p.svg"));
  put("w.arch", wall);
  const drawing = call("compile w.arch --cols 20 --charset ascii -f txt -o -").out;
  assert(Buffer.byteLength(drawing) === drawing.length && drawing.split("\n")[0].length === 20);
  // The negative test of the batch verdict is in repro.mjs.
  const batchCard = call("batch p.arch -o cards --error-svg --json");
  assert(read("cards/p.svg").startsWith("<svg") && batchCard.json.results[0].ok);
  call("batch w.arch --cols 20 --charset ascii -j 2 -f txt -o txt --json");
  assert(read("txt/w.txt").includes("---"));
  call("batch p.arch -o raster --install -f png -w 160 -s 2 --json");
  eq(bytes("raster/p.png").readUInt32BE(16), 320);
  const fail = json("batch b.arch missing.arch -o partial --json", 2);
  eq(
    fail.results.map((r) => r.error_kind),
    ["source", "environment"],
  );
  json("markdown d.md -o doc.md --json --keep-source --quiet --import-root ." + a11y);
  svg(read("doc-1.svg"));
  assert(read("doc.md").includes("<details>") && read("doc.md").includes(plan));
  json("md d.md --in-place --expected-hash " + sha(md) + " --json --install -f png -w 160 -s 2");
  eq(bytes("d-1.png").readUInt32BE(16), 320);
  assert(read("d.md").includes(plan));
  put("bad.md", md.replace(plan, "?"));
  eq(json("md bad.md --error-svg --json", 2).images[0].error_kind, "source");
  const ascii = json("preview - --ascii --cols=20 --charset ascii --json", 0, wall).ascii;
  assert(ascii.includes("---") && Buffer.byteLength(ascii) === ascii.length);
  const review = json("preview p.arch --review -w 300 -o review.png --install --import-root . --json");
  assert(review.marks.some((m) => m.code === "W_ROOM_DISCONNECTED") && Array.isArray(review.crops));
  const p = json("preview h.arch --combine-levels -w 230 -s 2 --quiet -o preview.png --json");
  eq([p.combined.levels.length, bytes("preview.png").readUInt32BE(16)], [2, 460]);
  eq(json("preview h.arch --level 2 -w 180 --overlay circulation --theme dark -o l.png --json").ok, true);
  eq(json("preview b.arch --error-svg -o err.png --json", 2).bytes, bytes("err.png").length);
  // A valid watch must stay alive and render its first artifact.
  const watched = "watch p.arch -o live.svg --install --json --import-root ." + a11y;
  const watch = call(watched, null, plan, { timeout: 1800 });
  assert(watch.timeout && watch.err.includes("watching") && JSON.parse(watch.out).ok);
  svg(read("live.svg"));
  // Wake on a real file edit and check the new dimensions using the Plan JSON export.
  put("edit-watch.arch", plan);
  const observer = spawn(process.execPath, [cli, "watch", "edit-watch.arch", "-f", "json", "-o", "live.json"], {
    cwd,
    env,
  });
  let banner = "";
  observer.stderr.on("data", (chunk) => {
    banner += chunk;
  });
  observer.stdout.resume();
  const closed = once(observer, "close");
  try {
    for (let i = 0; i < 100 && !banner.includes("watching"); i++) await delay(50);
    assert(banner.includes("watching"));
    eq(JSON.parse(read("live.json")).rooms[0].width, 3000);
    put("edit-watch.arch", plan.replace("3000", "4500"));
    let width;
    for (let i = 0; i < 100 && width !== 4500; i++) {
      await delay(50);
      try {
        width = JSON.parse(read("live.json")).rooms[0].width;
      } catch {}
    }
    eq(width, 4500);
  } finally {
    observer.kill("SIGTERM");
    await closed;
  }
  const wt = call(
    "watch p.json --from-json -f txt -o live.txt --charset ascii --cols 32 --scale 1 --quiet",
    null,
    plan,
    { timeout: 1800 },
  );
  assert(wt.timeout && has("live.txt"));
  const wh = call("watch h.arch --level 2 -o upper.svg --error-svg --json", null, plan, { timeout: 1800 });
  assert(wh.timeout && read("upper.svg").includes("卧室"));

  put("i.json", '{"rooms":2}');
  put("g.json", '{"r":[]}');
  const v = json(
    "validate p.arch --strict --graph g.json --intent i.json --feedback --profile residential-basic --taste generic --code E_PARSE --severity error --json --quiet --import-root .",
    2,
  );
  assert(!v.ok && v.graph.ok && !v.intent.ok && v.intent.feedback.length > 0 && v.diagnostics.length === 0);
  eq(json("validate p.arch --stage rooms --json").at_stage.stage, "rooms");
  eq(json("validate p.arch --fail-on-warning --json", 2).strict, true);
  const facts = "symmetry,syntax,depends,clearances,quantities,stairs,headroom,woflv,walls,provenance,egress";
  const f = json("describe - --json --facts " + facts + " --waste 100 --import-root .");
  for (const name of facts.split(",")) assert(name in f, name);
  eq(f.quantities.floor_area_with_waste_m2, 24);
  const zoned = house.replace("room id=z", 'zone east "区" { room id=z').replace('卧室"', '卧室" }');
  const d = json("describe - --zone east --room z --level 2 --select rooms --quiet --json", 0, zoned);
  eq(
    d.rooms.map((r) => [r.id, r.area_m2]),
    [["z", 20]],
  );
  assert(!("totals" in d));
  const csv = call("takeoff - -f csv --waste=100 --import-root . --quiet").out;
  assert(csv.includes("area_centreline_m2,12") && csv.includes("floor_area_with_waste_m2,24"));
  assert(call("takeoff - -f md").out.includes("area_centreline_m2"));
  eq(json("takeoff p.arch --json").quantities.rooms[0].perimeter_net_mm, 14000);
  eq(json("score p.arch --brief i.json --import-root . --quiet --json").score, 0);
  eq(json("score p.arch --taste generic --json").profile, "generic");
  eq(json("lint --profile residential-basic --rules --json").profile, "residential-basic");
  for (const verb of ["lint", "validate"]) {
    const l = json(verb + " p.arch --strict --code E_PARSE --severity error --import-root . --quiet --json", 2);
    assert(l.strict && !l.ok && l.filtered && !l.diagnostics.length && l.total_diagnostics >= 1);
    eq(json(verb + " p.arch --fail-on-warning --json", 2).ok, false);
  }
  eq(json("ast - --json --quiet", 0, house).ast.name, "家");
  const text = 'plan "家" {\n  ';
  assert(json("complete - --at " + text.length + " --quiet --json", 0, text).items.some((i) => i.label === "room"));
  const guard = " --expected-hash " + sha(plan);
  put("fmt.arch", plan);
  eq(json("fmt fmt.arch --write --json --quiet" + guard).written_hash, sha(bytes("fmt.arch")));
  eq(json("fmt - --json", 2, "?").parsed, false);
  assert(call("repair p.arch --quiet -o copy.arch --import-root ." + guard).err === "");
  eq(read("copy.arch"), plan);
  eq(json("repair - --json", 0, "?").source, "?");
  const changes =
    'plan "P" {\n wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }\n room id=r at (0,0) size 5000x4000\n door id=d at (2500,9000) width 900 wall exterior\n}';
  put("fix.arch", changes);
  const fixed = json("fix fix.arch --force --unsafe --dry-run --quiet -o no.arch --json --import-root .");
  assert(!fixed.wrote && fixed.diff && !has("no.arch"));
  assert(json("fix fix.arch --backup --json --expected-hash " + sha(changes)).wrote);
  eq(read("fix.arch.bak"), changes);
  eq(json("fix v.arch --refactor inline-let:W --dry-run --json").replaced, 1);
  const sheet = json("finish p.arch --only sheet --reissue --dry-run --json --import-root . --quiet" + guard);
  assert(!sheet.wrote && sheet.source.includes("paper "));
  // A 6 m wall occupies 600 mm at 1:10, longer than either A4 edge.
  const tight = `plan "Bare" {
 units mm
 paper A4
 scale 1:10
 north up
 wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
 room id=r at (0,0) size 6000x4000 label "Room" uses living
}`;
  const reissue = "finish - --only sheet --dry-run --json";
  assert(!json(reissue, 0, tight).changed);
  assert(json(reissue + " --reissue", 0, tight).changes.some((c) => c.kind === "replaced" && c.statement === "paper"));
  // Hard offset and tied distances from the focused CLI fixtures.
  const keep = `plan "P" {
 units mm
 wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
 room id=a at (0,0) size 6000x4000
 door id=d at (3000,600) width 900 wall shell
 keep offset d from a.top 600
}`;
  const tie = `plan "Tie" {
 wall id=a partition thickness 100 { (0,0) (1000,0) }
 wall id=b partition thickness 100 { (1000,0) (1000,800) }
 door id=d at (600,400) width 900
}`;
  const dry = "fix - --dry-run --json";
  for (const [source, flag, text] of [
    [keep, "--force", "hard keep"],
    [tie, "--unsafe", "needs review"],
  ]) {
    const plain = json(dry, 0, source);
    eq(plain.applied, []);
    assert(plain.unfixedWarnings.some((w) => w.reason?.includes(text)));
    eq(json(dry + " " + flag, 0, source).applied[0].code, "W_DOOR_OFF_WALL");
  }
  put("finished.arch", "old");
  json("finish p.arch -o finished.arch --backup --json");
  eq(read("finished.arch.bak"), "old");
  const row =
    'plan "Row" {\n' +
    Array.from({ length: 5 }, (_, i) => "  room at (" + 4000 * i + ',0) size 4000x5000 label "Studio"').join("\n") +
    "\n}\n";
  put("row.arch", row);
  const reroll = json("reroll row.arch --quiet --write --json --import-root . --expected-hash " + sha(row));
  assert(reroll.complete && reroll.wrote && read("row.arch").includes("for "));
  const e = json(
    "edit v.arch --room r --set size.w=3200 --old 3000 --via W --quiet --json --expected-hash " + sha(variable),
  );
  eq([e.written, e.before_mm, e.after_mm, read("v.arch")], [false, 3000, 3200, variable]);
  eq(
    json(
      "edit v.arch --room r --set size.w=3200 --old 3000 --via W --lock r --json --expected-hash " + sha(variable),
      2,
    ).written,
    false,
  );
  put("scale.arch", plan);
  eq(
    json("transform scale.arch --scale 2 --json --backup --quiet" + guard).written_hash,
    sha(plan.replace("3000x4000", "6000x8000")),
  );
  eq(read("scale.arch.bak"), plan);
  assert(!json("transform p.arch --scale 0.5 --dry-run -o skip.arch --json").wrote && !has("skip.arch"));
  eq(
    json("impact v.arch --set W=4000 --lock r --quiet --json --import-root .", 2).lock.violations[0].code,
    "E_LOCKED_ELEMENT_CHANGED",
  );
  eq(json("impact scale.arch --against p.arch --json").changed[0].area_m2.delta, 36);
  eq(json("diff - scale.arch --import-root . --json --quiet").rooms.changed[0].area_m2.delta, 36);
  eq(json("diff p.arch - --json", 2, "?").side, "after");
  eq(json("suggest - --json --quiet --import-root .", 0, "?").suggestions, []);
  const stale = " --expected-hash " + "0".repeat(64) + " --json";
  for (const cmd of [
    "fmt p.arch --write",
    "fix p.arch",
    "repair p.arch -o p.arch",
    "finish p.arch",
    "reroll p.arch --write",
    "edit p.arch --room r --set size.w=2000 --old 3000",
    "transform p.arch --scale 2",
    "md d.md --in-place",
  ]) {
    eq(json(cmd + stale, 4).code, "E_STALE_SOURCE");
    eq(read("p.arch"), plan);
  }
  const link = json("link - --json --quiet", 0, house);
  const compressed = Buffer.from(link.embed.split("#z=")[1], "base64url");
  eq([compressed.length, inflateRawSync(compressed).toString()], [link.bytes, house]);
  assert(!json("link b.arch --json").ok);
  const latest = (args) => json("doctor --json" + args).checks.find((c) => c.id === "latest");
  eq(latest("").status, "skipped");
  eq(latest(" --check-updates").found, "999.0.0");
  eq(json("spec --json").spec, readFileSync("spec.llm.md", "utf8"));
  eq(json("context --json --level full").context, readFileSync("llms-full.txt", "utf8"));
  assert(json("context --level starter --json").context.length <= 4000);
  for (const s of ["spec", "workflow", "cli", "errors"]) eq(json("context --section=" + s + " --json").section, s);
  eq(
    json("context --for door,furniture --json").topics.map((t) => t.topic),
    ["door", "furniture"],
  );
  eq(json("context --for dorr --json", 3).error_kind, "arguments");
  assert(json("new --list --json").templates.some((t) => t.name === "remodel"));
  json("init -o dir/ --json");
  eq(json("new -o dir/ --json", 1).error_kind, "environment");
  json("new --force -o dir/ --template remodel --quiet --json");
  eq(read("dir/plan.arch"), readFileSync("examples/remodel.arch", "utf8"));
  for (const [format, file] of [
    ["web", "two-room-web-project.json"],
    ["handoff", "handoff-roomplan.json"],
  ]) {
    const source = readFileSync("test/fixtures/openplan3d/" + file);
    const j = json(
      "import - --from openplan3d --format " + format + " --out " + format + ".arch --json --quiet",
      0,
      source,
    );
    eq(j.format, format);
    assert(!j.source && read(format + ".arch").includes("plan "));
  }
  eq(json("explain E_ROOM_SIZE --json").entry.code, "E_ROOM_SIZE");
  eq(json("explain E_UNKNOWN_CLI_07 --json", 3).error_kind, "arguments");

  // With a narrow root the sibling module must be refused. With the containing directory
  // selected the 9 m² room is visible. Include both sides of the one MiB file-size rule.
  mkdirSync(path("plans"));
  mkdirSync(path("shared"));
  const library = 'plan "Kit" { component box() { room at (0,0) size 3000x3000 } }';
  put("plans/import.arch", 'plan "P" { import "../shared/x.arch": box\n box()\n}');
  put("shared/x.arch", library.padEnd(1048576));
  const imports = "describe plans/import.arch --json --import-root ";
  eq(json(imports + "plans", 2).diagnostics[0].code, "E_IMPORT_OUTSIDE_ROOT");
  eq(json(imports + ".").totals.floor_area_m2, 9);
  put("shared/x.arch", library.padEnd(1048577));
  eq(json(imports + ".", 2).diagnostics[0].code, "E_IMPORT_TOO_LARGE");
  const missing = [...planned].filter((f) => !seen.has(f));
  console.log({ verbs: verbs.length, declared: planned.size, missing });
  eq(missing, []);
});
