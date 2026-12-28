// node report/repro.mjs [finding number] from the built checkout.
// Print the exact inputs, run the actual binary and extract the relevant fields.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { validateIntent, describe } from "../dist/index.js";
import { buildReviewSheet } from "../dist/cli/review.js";

const shell = "walls from rooms exterior 200 partition 100";
const room = "room id=a at (0,0) size ";
const plan = (...body) => ['plan "P" {', ...body, "}"].join("\n");
const source = "brief";
const test = (after, intent, extra = {}) => ({ after, intent, ...extra });
const pivot = (ends) => plan("wall id=p partition thickness 100 { " + ends + " }", "door id=d on p at 2000 width 900");
const tower = (front) =>
  plan(
    ...[0, 1].flatMap((i) => [
      "level " + i + " {",
      room + "4000x4000",
      shell,
      ...(front === i ? ["door on a.top at center width 900"] : []),
      "stair id=s at (500,700) size 900x2600 dir " + (i ? "down" : "up"),
      "}",
    ]),
  );
const wall = (id) => plan(room.replace("id=a", "id=" + id) + "4000x4000", shell);
const fixed = plan(room + "3000x4000", "keep fixed a.left at 0");
const tie = (w) => plan(room + w + "x4000", "keep fixed a.right at 1000");
const under = plan(room + "2999.999x4000");
const bedroom = { concept: "卧室", areaM2: { min: 12, source } };
const cases = [
  test(
    plan(
      'room id=exterior at (0,0) size 3000x4000 label "甲"',
      'room id=b right-of exterior size 3000x4000 label "乙"',
      shell,
      "door between exterior and b at center width 800",
    ),
    { reachable: true },
    { graph: true, review: true, second: { adjacency: { requiredEdges: { 甲: ["乙"] }, source } } },
  ),
  test(
    plan(
      'room id=a at (0,0) size 2000x4000 label "过厅" uses hall',
      "room id=b right-of a size 3000x4000 uses bedroom",
    ),
    { rooms: 1, roomsInclude: [{ concept: "过厅" }] },
    { second: { rooms: 1, roomsInclude: [{ concept: "hall" }] } },
  ),
  test(plan(room + '3000x4000 label "卧室"', 'room id=b right-of a size 3500x4000 label "卧室"', shell), {
    roomsInclude: [bedroom, bedroom],
  }),
  { before: pivot("(0,0) (4000,0)"), after: pivot("(2000,-2000) (2000,2000)"), lock: "d" },
  { before: wall("exterior"), after: wall("exterior").replace("200", "400") },
  test(tower(1), { reachable: true }, { graph: true, control: tower(0) }),
  test(plan(room + '3000x4000 label "卧室"', 'room id=b at (1500,0) size 3000x4000 label "卧室"'), {
    roomsInclude: [{ ...bedroom, count: { min: 2 } }],
    totalAreaM2: { max: 18, source },
  }),
  { before: fixed, after: fixed.replace("at 0\n", "at 0 soft\n") },
  test(plan(room + "3000x4000", "room at (5000,0) size missing x 3000"), { totalAreaM2: { max: 1, source } }),
  { after: plan("grid 100", "wall id=p exterior thickness 210 { (0,0) arc (4000,0) radius 2500 cw }"), review: true },
  test(
    under,
    { roomDimensions: [{ room: "a", widthMm: { min: 3000, source }, sizeMm: { w: 3000, h: 4000, source } }] },
    { second: { roomDimensions: [{ room: "a", widthMm: { min: 2999.999, max: 2999.999, source } }] } },
  ),
  { before: tie(1000), after: tie(1000.0005) },
  test(plan(room + "4096.003x3500"), {
    roomsInclude: [{ concept: "a", areaM2: { min: 14.336011, source } }],
    totalAreaM2: { min: 14.336011, source },
  }),
  test(plan(room + "3200x4200", shell), { roomsInclude: [{ concept: "a", areaM2: { min: 11.995, source } }] }),
  { after: plan(...[0, 1].map((l) => "level " + l + " { " + room + '3000x4000 label "url(#卧室)" }')), combine: true },
];

const binary = resolve("dist/cli.js");
const dir = mkdtempSync("report/.mini-");
function put(file, content) {
  console.log(file, "\n" + content);
  writeFileSync(join(dir, file), content);
}
function run(args, exits = [0, 2]) {
  const result = spawnSync(process.execPath, [binary, ...args.split(" ")], { cwd: dir, encoding: "utf8" });
  console.log("$ node dist/cli.js " + args, "(exit " + result.status + ")");
  assert(exits.includes(result.status), result.stderr + " " + result.stdout.slice(0, 350));
  if (result.status === 3) {
    console.log(result.stderr.trim());
    return;
  }
  return args.includes("--json") ? JSON.parse(result.stdout) : result.stdout;
}
function check(text, intent) {
  put("brief.json", JSON.stringify(intent));
  const { ok, intent: answer, diagnostics } = run("validate p.arch --intent brief.json --json");
  const val = validateIntent(text, intent);
  assert.equal(answer.satisfied, val.satisfied);
  console.log(
    JSON.stringify({
      ok,
      diagnostics: diagnostics.map((d) => d.code),
      intent: answer,
      details: val.assertions.map((a) => a.detail),
    }),
  );
}
function replay({ before, after, intent, second, control, graph, review, lock, combine }) {
  if (before) put("old.arch", before);
  put("p.arch", after);
  if (intent) check(after, intent);
  if (second) check(after, second);
  if (graph) {
    const d = run("describe p.arch --json");
    console.log(JSON.stringify({ access: d.access, levels: d.levels?.map((l) => l.access), vertical: d.vertical }));
  }
  if (before) {
    const cmd = "impact p.arch --against old.arch --json";
    const { changed, held, keeps, totals } = run(cmd);
    console.log(JSON.stringify({ changed, held, keeps, totals }));
    if (keeps) console.log("describe().keeps", JSON.stringify([describe(before).keeps, describe(after).keeps]));
    if (lock) console.log(JSON.stringify(run(cmd + " --lock " + lock).lock));
  }
  if (review) {
    run("compile p.arch --review -o -", [3]);
    const result = run("preview p.arch --review --json -o sheet.png", [0]);
    const sheet = buildReviewSheet(after);
    console.log(
      JSON.stringify({
        marks: result.marks,
        entrance: sheet.svg.includes(">ENTRANCE<"),
        ring: sheet.svg.match(/id="rv-rings"><path d="([^"]+)"/)?.[1],
      }),
    );
  }
  if (combine) {
    const svg = run("compile p.arch --annotate --combine-levels -o -", [0]);
    console.log([...new Set(svg.match(/data-arch-label="[^"]+"/g))]);
  }
  if (control) {
    put("p.arch", control);
    check(control, intent);
  }
}
function cleanUp() {
  for (const file of ["old.arch", "p.arch", "brief.json", "sheet.png"]) {
    const path = join(dir, file);
    if (existsSync(path)) unlinkSync(path);
  }
  rmdirSync(dir);
}
try {
  const ids = process.argv.slice(2).map(Number);
  for (const n of ids.length ? ids : cases.map((_, i) => i + 1)) {
    assert(cases[n - 1], "Use a finding number from 1 to " + cases.length);
    console.log("\n#", n);
    replay(cases[n - 1]);
  }
} finally {
  cleanUp();
}
