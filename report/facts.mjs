import { execFileSync } from "node:child_process";
import { compile, describe, renderAscii } from "../dist/index.js";
import assert from "node:assert/strict";
import { browserRun, cli, seed } from "./common.mjs";

const walls = "walls from rooms exterior 200 partition 100";
const source = 'plan "Test" { dims auto rooms clear room id=r at (0,0) size 4000x2000 label "Hall" ' + walls + " }";
const svg = cli(source, "compile", "--accessible", "--annotate", "-o", "-");
console.log(svg.split("\n").filter((x) => /3800|aria-label=|<desc /.test(x)));
const summary = JSON.parse(cli(source, "describe", "--json"));
console.log(summary.caption);
await browserRun(async (browser) => {
  const page = await browser.newPage();
  const session = await page.context().newCDPSession(page);
  await page.setContent(svg.replace('role="img"', 'role="group"'));
  const ax = (await session.send("Accessibility.getFullAXTree")).nodes
    .filter((x) => !x.ignored)
    .map((x) => [x.role.value, x.name?.value, x.description?.value]);
  console.log(JSON.stringify(ax));
  assert(svg.includes("3800 × 1800 mm"));
  assert(!JSON.stringify(ax).includes("3800"));
});

let state = seed;
function next(n) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state % n;
}
const names = ["Hall", "Study", "房间", "台所", "거실", "غرفة 12", "חדר 34", "ห้อง", "Cafe\u0301", "🏠", "A & B", ""];
const seen = new Set();
const rows = [];
for (let i = 0; i < 48; i++) {
  const w = 3000 + 100 * next(30),
    h = 2000 + 100 * next(25);
  const name = names[i % names.length];
  const src =
    'plan "Box ' +
    i +
    '" { dims auto all room id=r at (0,0) size ' +
    w +
    "x" +
    h +
    ' label "' +
    name +
    '" ' +
    walls +
    " door id=d on r.top at 1000 from start width 900 swing in window id=w on r.bottom at 1500 from start width 1200 }";
  seen.add(src);
  const r = compile(src, { annotate: true, accessible: true });
  assert.deepEqual(r.errors, []);
  const d = describe(src, { captionAreaBasis: true });
  const net = ((w - 200) * (h - 200)) / 1e6;
  const gross = (w * h) / 1e6;
  assert.equal(d.rooms[0].net_area_m2, net);
  assert.equal(d.totals.floor_area_m2, gross);
  assert.deepEqual(d.access.entrances, ["d"]);
  assert.equal(d.totals.doors, 1);
  assert.equal(d.totals.windows, 1);
  const spoken = name || "Room 1";
  assert.equal(
    r.scene.caption,
    '"Box ' +
      i +
      '" — a 1-room floor plan, ' +
      gross +
      " m² to wall centrelines total: " +
      spoken +
      " (" +
      net +
      " m² net); 1 door, 1 window, entrance via the door to " +
      spoken +
      ".",
  );
  assert.equal(d.caption, r.scene.caption.replace("the door to " + spoken + ".", "d.").replace(": Room 1 (", ": r ("));
  const ids = [...r.svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  const primaries = r.svg.split("\n").filter((x) => x.includes("data-arch-primary"));
  assert.deepEqual(primaries.map((x) => x.match(/data-arch-id="([^"]+)"/)[1]).sort(), ["d", "r", "w"]);
  assert(primaries.every((x) => x.includes('role="button" tabindex="-1" aria-label=') && !x.includes("aria-hidden")));
  for (const mm of [w, h, w + 200, h + 200, 900, 1200])
    assert(r.svg.includes('aria-label="Dimension ' + mm + ' millimetres"'));
  const txt = renderAscii(r.scene, { cols: 64, charset: "ascii" }).split("\n");
  assert(txt.findIndex((x) => x.includes("o")) < txt.findLastIndex((x) => x.includes("=")));
  assert(txt[0].includes("o"));
  assert(txt.some((x) => x.includes(name || "r")));
  rows.push([i, name, txt.filter(Boolean)]);
  console.log(src, net, r.scene.caption);
}
assert.equal(seen.size, 48);
console.log({ seed, controls: seen.size });

const drift = JSON.parse(
  execFileSync(
    "python3",
    [
      "-c",
      `
import json, sys, wcwidth
drift = []
for i, name, rows in json.load(sys.stdin):
    expected = wcwidth.wcswidth(rows[0])
    for row in rows[1:]:
        cells = wcwidth.wcswidth(row)
        if cells != expected:
            drift.append([i, name, row, cells, expected])
print(json.dumps(drift))
`,
    ],
    { input: JSON.stringify(rows), encoding: "utf8" },
  ),
);
console.log("Variable row widths", drift);
