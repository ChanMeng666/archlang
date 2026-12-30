import { api, cli, roots } from "./pair.mjs";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
const dir = mkdtempSync((process.env.OUT || tmpdir()) + "/probe-");
const w = "wall exterior thickness 200 ";
const rooms = "room id=a at (0,0) size 3000x2000 room id=b right-of a size 3000x2000 ";
const body = "room id=r at (0,0) size 1200x4000";
const arc = "room polygon (-2000,0) arc (2000,0) radius 2000 cw ";
const bed = "room id=r at (0,0) size 4000x3000 uses bedroom ";
const hall = "room id=s at (4000,0) size 4000x3000 uses hall ";
const derive = "walls from rooms exterior 200 partition 100 ";
const roof =
  "wall id=x exterior thickness 100 { (0,0) (4000,0) } wall exterior thickness 100 { (4000,0) (0,3000) (0,0) } roof overhang 200";
const minimum = { concept: "bedroom", areaM2: { min: 13, source: "size" } };
const tests = {
  roof,
  roofWall: roof + " wall x",
  hinge:
    bed +
    derive +
    "window casement on r.top at corner r.right width 800 hinge right window on r.right at corner r.top width 900",
  roomArea: [bed, { roomsInclude: [minimum] }],
  impossible: [bed, { roomsInclude: [minimum], totalAreaM2: { max: 12, source: "total" } }],
  window: [bed, { roomsInclude: [{ concept: "bedroom", windows: { min: 1 } }] }],
  windowMax: [
    bed + "wall id=w exterior thickness 720 { (0,-360) (4000,-360) } window on w at 2000 width 800",
    { roomsInclude: [{ concept: "bedroom", windows: { min: 0, max: 0 } }] },
  ],
  fixture: [bed, { roomsInclude: [{ concept: "bedroom", fixtures: [{ category: "bed", min: 1 }] }] }],
  links: [bed + hall, { reachable: true, adjacency: { requiredEdges: { hall: ["bedroom"] }, source: "door" } }],
  cutoff: [
    "level 1 { " + bed + derive + "door on r.top at center width 900 } level 2 { " + hall + " }",
    { reachable: true },
  ],
  letTrue: "let true = 7",
  letFalse: "let false = 0",
  component: "component true() {} place true() as a at (0,0)",
  param: "component c(false) {}",
  fn: "let f(true) = 1",
  loop: "for false in 0..1 { column at (0,0) size 100x100 }",
  alias: "component c() {} place c() as true at (0,0)",
  module: 'import "lib.arch" as false',
  named: 'import "lib.arch": c as true',
  id: "room id=true at (0,0) size 2000x2000",
  assign: "max = 1",
  constant: "false = 1",
  shadow: "let max = 2 max = 3",
  jump: "let n = len(9007199254740994..9007199254740996)",
  glued: "room at (0,0) size 1mx1/2in",
  dot: "component c() { let a.b = 1 }",
  face: w + "face left { (0,0) (1000,10) }",
  corner: w + "face left { (0,0) (1000,0) } " + w + "face right { (1000,0) (2000,0) }",
  grid: "grid 20 wall partition thickness 100 face left { (0,0) (1000,0) }",
  range: w + "face left { (0,33554400) (1000,33554400) }",
  status: w + "status new status new { (0,0) (1000,0) }",
  retaining: w + "retaining left retaining left { (0,0) (1000,0) }",
  order: w + "retaining left status new { (0,0) (1000,0) }",
  retrace: arc + "arc (-2000,0) radius 2000 ccw",
  cross: arc + "(2000,-2500) (130,-1993) (-2000,-2500)",
  clear: "grid 500 room id=a at (0,0) clear 100x2000 walls from rooms exterior 100 partition 100",
  short: rooms + "wall partition thickness 2001 between a and b",
  derive: rooms + "walls from rooms exterior 200 partition 2001",
  width: rooms + "walls from rooms exterior 200 partition 100 { open between a and b width 1801 }",
  cycle: 'import "cycle.arch": *',
  unresolved: ["room", { rooms: 0 }],
  span: [
    "grid 0 " + body + " walls from rooms exterior 200.00025 partition 100",
    { roomDimensions: [{ room: "r", clearSpanMm: { min: 1000, source: "brief" } }] },
  ],
  area: [
    "grid 0 room id=r polygon (0,0) (2000.8,0) (2000.8,6250) (0,6250)",
    { totalAreaM2: { max: 12.5, source: "brief" } },
  ],
};
writeFileSync(dir + "/lib.arch", 'plan "L" { component c() {} }');
for (const [key, test] of Object.entries(tests)) {
  if (process.argv[2] && key !== process.argv[2]) continue;
  const [statement, brief] = Array.isArray(test) ? test : [test];
  const src = 'plan "P" { ' + statement + " }";
  const file = ["cycle", "module", "named"].includes(key) ? dir + "/" + key + ".arch" : "-";
  if (file !== "-") writeFileSync(file, src);
  if (brief) writeFileSync(dir + "/brief.json", JSON.stringify(brief));
  const args = brief ? ["validate", file, "--intent", dir + "/brief.json", "--json"] : ["compile", file, "--json"];
  const results = [];
  for (const i of [0, 1]) {
    const { code, json, err } = await cli(i, src, args);
    if (process.env.REAL || process.argv[2]) {
      const p = spawnSync(process.execPath, [roots[i] + "/dist/cli.js", ...args], { input: src, encoding: "utf8" });
      if (p.status !== code || JSON.stringify(JSON.parse(p.stdout)) !== JSON.stringify(json))
        throw Error("driver mismatch " + key);
    }
    const ds = [
      ...(json?.diagnostics || []).filter((d) => d.severity === "error"),
      ...(json?.intent?.violations || []),
    ];
    results.push([code, ...ds.map((d) => d.code), ...(!json ? [err] : [])]);
    if (process.argv[2]) console.log(src, brief || "", code, ds, json?.intent?.measures);
  }
  console.log(key, JSON.stringify(results));
}
console.log(
  "Added errors",
  Object.keys(api[1].ERROR_CATALOG).filter((k) => k.startsWith("E_") && !api[0].ERROR_CATALOG[k]),
);
