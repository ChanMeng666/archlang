// Run from the repository root. Real CLI writes go only to a newly
// allocated directory, never to an argument or to an existing .arch.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { compile, describe, finish, lint, resolvePlan } from "../dist/index.js";
import { box } from "./geometry.mjs";

const wrap = (...lines) => ['plan "P" {', ...lines, "}"].join("\n");
const wall = "walls from rooms exterior 200 partition 100";
const room = (size, use) => "room id=r at (0,0) size " + size + " uses " + use;
const rect = (size, use, ...lines) => wrap(room(size, use), wall, ...lines);
const grid = (size, use) => wrap("grid 200", room(size, use), wall.replace("100", "200"));
const dining = room("3000x3000", "dining");
const partition = (t) => "wall id=w partition thickness " + t + " { (300,1500) (2700,1500) }";
const path = (width) =>
  wrap(
    room("1700x6000", "dining"),
    "room id=s below r size 1700x2000 uses hall",
    wall,
    "door on r.top at center width 900 swing outward",
    "door between r and s at center width " + width + " swing into s",
  );
const sym = (size, xy) => rect(size, "living", "column at (" + xy + ") size 200x200");
const cr = wrap(dining, "# c", "column at (100,100) size 200x200");
const kept = wrap(
  "  # α 🎯",
  "  " + room("4000x3000", "office") + " # keep\t",
  "  " + wall,
  "  furniture desk in r anchor top flush size 1200x600 rotate 0 # 原样",
  "  # tail",
);
const inputs = {
  cr: cr.replaceAll("\n", "\r"),
  thin: wrap(dining, partition(30)),
  sill: wrap(dining, partition(100), "window on w at center width 2000 sill 900"),
  path: path(750),
  cut: rect(
    "1700x6000",
    "dining",
    "door on r.top at center width 900 swing outward",
    "door on r.bottom at center width 900 swing outward",
  ),
  grid: grid("1600x1400", "office"),
  window: rect("1800x3000", "bedroom", "window on r.top width 1200 sill 0", "window on r.bottom width 1200 sill 1600"),
  short: wrap(room("6000x2500", "kitchen"), "wall id=w partition thickness 100 { (0,0) (2800,0) }"),
  cap: rect("5000x5000", "kitchen bedroom living office"),
  pair: rect("1300x1300", "living office"),
  mixed: grid("1600x1600", "bedroom office"),
  column: rect("1600x1000", "office", "column at (700,400) size 200x200"),
  sink: wrap(room("1300x1400", "kitchen"), "wall id=w partition thickness 100 { (0,0) (1300,0) }"),
  already: wrap("grid 200", room("2000x2000", "living"), wall),
  tabs: 'plan "P" {\troom at (0,0) size 1200x1200}',
  sym: sym("2700x3000", "1100,1500"),
  symR: sym("3000x2700", "1300,1100"),
  symM: sym("2700x3000", "1400,1500"),
  // Controls
  lf: cr,
  crlf: cr.replaceAll("\n", "\r\n"),
  thicker: wrap(dining, partition(31)),
  solid: wrap(dining, partition(100)),
  wider: path(900),
  clear: rect("1600x1000", "office"),
  kept,
  keptCRLF: kept.replaceAll("\n", "\r\n"),
  levels: wrap("  level 0 {", "    " + dining + " # ground", "  }", "  level 1 {", "    " + dining + " # upper", "  }"),
  reissue: wrap("  paper A4 landscape # s", "  scale 1:10 # m", "  " + room("10000x8000", "dining")),
};
const witness = {
  grid: "furniture desk in r anchor top-left flush size 1200x600 rotate 0",
  window: "furniture bed in r anchor bottom-left flush size 1500x2000 rotate 180",
  short: ["kitchen_sink 400", "counter 1100", "stove 1700", "counter 2300"]
    .map((row) => {
      const [word, pos] = row.split(" ");
      return "furniture " + word + " against wall w offset " + pos + " side left in r";
    })
    .join("\n"),
  sink: "furniture kitchen_sink against wall w offset 400 side left in r",
};
function elements(s) {
  const { levels, ir } = resolvePlan(s);
  return levels.length ? levels.flatMap((l) => l.ir.elements) : ir.elements;
}
const codes = (s) => {
  const c = compile(s);
  assert.equal(c.errors.length, 0, s);
  return [c.diagnostics, lint(s), lint(s, { profile: "accessibility-advisory" })].map((list) =>
    list.map((d) => d.code).sort(),
  );
};
function route(s) {
  const c = describe(s).circulation;
  return {
    hall: c.rooms.find((r) => r.roomId === "s") ?? null,
    blocked: c.blocked,
    warnings: lint(s)
      .filter((d) => d.code === "W_PATH_TOO_NARROW")
      .map((d) => d.message),
  };
}
function undo(source, r) {
  // For a single furnish insertion remove the exact byte delta at the
  // reported offset, even if the inserted line ending differs from the file.
  if (r.changes.length && r.changes.every((c) => c.stage === "furnish" && c.span.start === r.changes[0].span.start)) {
    const pos = r.changes[0].span.start;
    const end = pos + r.source.length - source.length;
    return Buffer.from(r.source.slice(0, pos) + r.source.slice(end)).equals(Buffer.from(source));
  }
  // Match only whole, newly added statements. The fixtures have no authored
  // duplicate of an added line. Reverse explicitly licensed replacements too.
  const additions = new Set(r.changes.filter((c) => c.kind === "added").map((c) => c.text));
  let got = r.source
    .split(/(?<=\n)/)
    .filter((line) => !additions.has(line.trim()))
    .join("");
  for (const c of r.changes)
    if (c.kind === "replaced") {
      assert(["paper", "scale"].includes(c.statement));
      got = got.replace(c.text, c.from);
    }
  return Buffer.from(got).equals(Buffer.from(source));
}
const ids = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(inputs);
for (const id of ids) assert(Object.hasOwn(inputs, id), id);
const dir = mkdtempSync("report/.write-");
const file = dir + "/p.arch";
function cli(flags) {
  const args = ["dist/cli.js", "finish", file, ...flags, "--json"];
  const child = spawnSync(process.execPath, args, { encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr || child.stdout);
  const r = JSON.parse(child.stdout);
  assert(r.ok);
  assert.deepEqual(readFileSync(file), Buffer.from(r.source));
  return r;
}
let checks = 0,
  byteMisses = 0;
try {
  for (const id of ids) {
    const src = inputs[id];
    console.log("\n" + id, JSON.stringify(src));
    const before = codes(src);
    console.log("before", JSON.stringify(before));
    if (id === "path" || id === "wider") console.log("before walk", JSON.stringify(route(src)));
    if (witness[id]) {
      const alt = src.slice(0, -1) + witness[id] + "\n}";
      console.log("witness", JSON.stringify(witness[id]), JSON.stringify(codes(alt)));
      if (id !== "sink")
        assert(
          codes(alt).every((row, i) =>
            row.every((k) => row.filter((z) => z === k).length <= before[i].filter((z) => z === k).length),
          ),
        );
    }
    const modes = [["--only", "furnish"], id === "reissue" ? ["--reissue"] : []];
    for (const flags of modes) {
      const opts = flags.length === 2 ? { only: "furnish" } : flags.length ? { reissue: true } : {};
      writeFileSync(file, src, { flag: "wx" });
      const r = cli(flags);
      assert.equal(r.source, finish(src, opts).source);
      const next = cli(flags);
      assert(!next.changed && !next.wrote && next.source === r.source);
      const restored = undo(src, r);
      checks++;
      if (!restored) byteMisses++;
      const after = elements(r.source);
      const pieces = after.filter((e) => e.kind === "furniture").map((f) => [f.category, ...box(f), f.rotate ?? 0]);
      const notes = (a) => a.unresolved.filter((n) => n.stage === "furnish").map((n) => n.reason);
      console.log(
        flags.join(" ") || "full",
        JSON.stringify({
          changed: r.changed,
          wrote: r.wrote,
          restored,
          secondChanged: next.changed,
          columns: [elements(src), after].map((es) => es.filter((e) => e.kind === "column").length),
          pieces,
          notes: notes(r),
          secondNotes: notes(next),
          codes: codes(r.source),
        }),
      );
      if (id === "path" || id === "wider") console.log("after walk", JSON.stringify(route(r.source)));
      if (!restored || id === "cr" || process.env.VERBOSE) console.log("disk", JSON.stringify(r.source));
      unlinkSync(file);
    }
  }
} finally {
  if (existsSync(file)) unlinkSync(file);
  rmdirSync(dir);
}
console.log(JSON.stringify({ inputs: ids.length, checks, byteMisses }));
