import { read, scan } from "./docs.mjs";
import { cli } from "./cli.mjs";
import { isolated } from "./temporary.mjs";
import { compile, describe, lint, makeVirtualWorld } from "../dist/index.js";
import { extractKnobs } from "../playground/src/knobs.ts";
import { writeFileSync as put, existsSync } from "node:fs";
import { isDeepStrictEqual as same } from "node:util";
const blocks = [...scan()].filter((x) => x.kind === "block");
const page = (name) => (line) => {
  const b = blocks.find((x) => x.file === "docs/" + name + ".md" && x.line === line);
  if (!b) throw Error(name + " " + line);
  return b.body;
};
const ref = page("language-reference"),
  fix = page("furniture"),
  edit = page("edit-one-room"),
  news = page("whats-new");
const fromImage = blocks.find((x) => x.file === "docs/from-an-image.md" && x.info === "arch").body;
const pair = read("docs-site/public/recipes/measured-pair.arch");
const knob = read("examples/knob-flat.arch");
const house = read("examples/two-storey.arch");
const studio = read("examples/studio.arch");
let checks = 0,
  failed = 0;
function test(id, value, want = true) {
  checks++;
  if (!same(value, want)) {
    failed++;
    console.log("review", id, JSON.stringify({ value, want }).slice(0, 350));
  }
}
const rooms =
  "room id=r_bed at (4000,0) size 4000x4000 room id=r_kitchen at (0,0) size 4000x4000 room id=r_bath at (0,4000) size 4000x4000 room id=r_living at (4000,4000) size 4000x4000 ";
const walls =
  "wall id=north exterior thickness 200 { (0,0) (4000,0) } wall id=w_west exterior thickness 200 { (0,0) (0,4000) } wall id=v exterior thickness 200 { (0,8000) (4000,8000) (4000,4000) }";
const world = makeVirtualWorld({ "wing.arch": 'plan "P" { room at (0,0) size 3000x3000 }' });
const fragments = [
  [365, "let WALL = 200"],
  [544, "let compact = true"],
  [552, "let i = 1 let x = 0 let W = 3000 let H = 3000 let L = 3000"],
  [677, ref(649) + "\nroom id=hall at (18000,0) size 6000x12000"],
  [803, ""],
  [908, "let rooms = 3 let COUNT = 3 let W = 3000 let H = 3000"],
  [1001, "let COUNT = 3"],
  [1077, "let GAP = 200 let x = 500 let area = 1000000"],
  [2359, "room id=r_living at (0,0) size 4000x4000 wall id=w_south exterior thickness 200 { (0,4000) (4000,4000) }"],
  [2721, "wall id=w_part partition thickness 100 { (4000,0) (4000,12000) }"],
  [2886, rooms + walls],
  [34, rooms + walls, fix],
  [644, rooms + walls, fix],
  [127, "room id=living at (0,0) size 5000x4000 room id=bed at (5000,0) size 3000x4000", fix],
];
for (const [line, prefix, get = ref] of fragments) {
  const src = 'plan "P" {\n' + prefix + "\n" + get(line) + "\n}";
  test(
    "fragment " + line,
    compile(src, { world })
      .diagnostics.filter((d) => d.severity === "error")
      .map((d) => d.code),
    [],
  );
}
const knobs = extractKnobs(knob, compile(knob).ast);
test("knob count", knobs.length, 3);
let tries = 0;
function trial(s, k) {
  if (k < 0) {
    tries++;
    test(
      "sliders " + tries,
      [...compile(s).diagnostics, ...lint(s)].map((d) => d.code),
      [],
    );
    return;
  }
  const { span, min, value, max } = knobs[k];
  for (const n of [min, value, max]) trial(s.slice(0, span.start) + n + s.slice(span.end), k - 1);
}
trial(knob, knobs.length - 1);
const table = read("docs/edit-one-room.md")
  .split("\n")
  .filter((l) =>
    /^\| (Original|Divider 100|West wall 240|East wall 240|Outside width 7250|Outside depth 4250)/.test(l),
  );
const overrides = ["", "shift=100", "west_t=240", "east_t=240", "outside_w=7250", "outside_d=4250"];
for (const [i, arg] of overrides.entries()) {
  const [key, value] = arg.split("=");
  const s = i ? pair.replace(new RegExp("let " + key + " = [0-9]+"), "let " + key + " = " + value) : pair;
  const d = describe(s);
  const widths = d.rooms.map((r) => r.bbox.w);
  const clear = widths.map((w, j) => w - 50 - ((j === 0 ? i === 2 : i === 3) ? 120 : 100));
  const areas = d.rooms.map((r) => r.net_area_m2);
  test(
    "independent areas " + i,
    areas,
    clear.map((w) => (w * 38) / 10000),
  );
  const numbers = table[i]
    .split("|")
    .slice(2)
    .join(" ")
    .replaceAll("−", "-")
    .match(/-?\d+(?:\.\d+)?/g)
    .map(Number);
  test(
    "table " + i,
    [...widths, ...clear, ...areas, d.bbox_outer.w, d.bbox_outer.h, ...d.keeps.map((k) => k.residual_mm)],
    numbers,
  );
}
const run = (cmd, s) => cli(cmd.split(/ +/), s);
await isolated(async () => {
  put("plan.arch", fromImage);
  put("old.arch", fromImage);
  put("measured-pair.arch", pair);
  put("cabin.arch", news(161));
  put("cabin2.arch", news(161).replaceAll("12ft", "13ft"));
  put("house.arch", house);
  put("museum.arch", ref(5593));
  for (const cmd of [
    "validate plan.arch --strict --json",
    "lint plan.arch",
    "describe plan.arch",
    "finish plan.arch --dry-run",
    "compile plan.arch -o plan.svg",
    "compile plan.arch -o plan.dxf -f dxf",
    "compile plan.arch -o plan.pdf -f pdf",
  ]) {
    const r = await run(cmd);
    test(cmd, r.status, 0);
    if (cmd === "describe plan.arch") test("studio text", r.out.includes(page("from-an-image")(97)));
  }
  for (const [cmd, lines, status] of [
    ["impact old.arch --set split=3200 --lock r_main,w_main", edit(28), 0],
    ["impact old.arch --set hall_d=1700 --lock r_main,w_main,d_front", edit(57), 2],
    ["impact cabin2.arch --against cabin.arch --lock shell,front", news(111), 2],
  ]) {
    const r = await run(cmd);
    test(cmd, r.status, status);
    for (const line of lines.split("\n"))
      if (line.trim() !== "...") test(cmd + " " + line, (r.out + r.err).includes(line));
  }
  put("old.arch", fromImage.replace(/}\s*$/, "\n" + edit(88) + "\n}"));
  const residual = await run("impact old.arch --set hall_d=1700");
  test("residual", (residual.out + residual.err).includes("residual 0 → -200 mm"));
  for (const arg of overrides.slice(1))
    test("impact " + arg, (await run("impact measured-pair.arch --set " + arg)).status, 0);
  for (const line of [5234, 5704])
    for (const text of ref(line).split("\n")) {
      const cmd = text.split("#")[0].trim().replace("archlang ", "").replaceAll('"', "");
      const r = await run(cmd);
      test(cmd, r.status, 0);
      if (cmd === "compile house.arch --json") test("no write", JSON.parse(r.out).written, false);
    }
  for (const file of [
    "house.L1.svg",
    "house.L2.svg",
    "storey-1.svg",
    "storey-2.svg",
    "upper.svg",
    "upper.png",
    "house.svg",
  ])
    test(file, existsSync(file));
  put("museum.arch", 'plan "P" {\n' + ref(649) + "\n}");
  test("west.main", (await run("describe museum.arch --room west.main --json")).status, 0);
  put("plan.arch", studio);
  for (const cmd of [
    "describe plan.arch --facts clearances --json --select clearances",
    "describe plan.arch --facts quantities --waste 10 --json --select quantities",
    "describe house.arch --facts stairs --json --select stairs",
    "takeoff plan.arch --format csv",
    "compile plan.arch --theme rendered -o plan.svg",
    "lint --rules --profile uk-residential-advisory --json",
    "compile house.arch --view iso -o iso.svg",
    "compile house.arch --view axon -o axon.pdf -f pdf",
    "compile plan.arch --overlay circulation -o route.svg",
    "preview plan.arch --review -o review.png --json",
  ])
    test(cmd, (await run(cmd)).status, 0);
  put("plan.arch", 'plan "P" { room }');
  for (const [cmd, status] of [
    ["impact plan.arch --set W=4500", 2],
    ["fmt plan.arch", 2],
    ["reroll plan.arch", 2],
    ["repair plan.arch", 0],
    ["suggest plan.arch", 0],
    ["complete plan.arch --at 0", 0],
    ["link plan.arch", 0],
  ])
    test("parse " + cmd, (await run(cmd + " --json")).status, status);
});
console.log({ checks, failed, fragments: fragments.length, tries });
if (failed) process.exitCode = 1;
