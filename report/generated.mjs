// Run at the repository root after npm run build. No files or network used.
import { compile, describe, lint } from "../dist/index.js";
import { isDeepStrictEqual as same } from "node:util";
let seed = 140014;
const random = (n) => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) % n;
const inputs = new Set(),
  failures = new Map();
let source,
  assertions = 0;
function expect(key, actual, expected) {
  assertions++;
  if (same(actual, expected)) return;
  if (!failures.has(key)) failures.set(key, { count: 0, actual, expected, source });
  failures.get(key).count++;
}
function start(s) {
  source = s;
  if (inputs.has(source)) throw Error("duplicate input");
  inputs.add(s);
  return compile(s, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);
}
// Transform corners using trigonometry instead of the compiler's D4 tables.
// The window sits on the local top edge. Reflecting y reverses its normal.
const compass = "NESW";
for (let i = 0; i < 504; i++) {
  const w = (60 + random(60)) * 100,
    h = (30 + random(30)) * 100;
  const bearing = [0, 44.999, 45, 45.001, 90, 134.999, 135, 180, 224.999, 225, 270, 314.999, 315, 359.999][i % 14];
  const name = i % 3 ? "书房" : "";
  const frames = ["a", "b"].map((id, j) => ({
    id,
    x: (j ? 20000 : -20000) + random(200),
    y: random(1000) - 500,
    q: (i + j) % 4,
    mirror: ["", "x", "y"][(Math.floor(i / 4) + j) % 3],
  }));
  const body = frames
    .map(
      ({ id, x, y, q, mirror }) =>
        `place wing() as ${id} at (${x},${y}) rotate ${q * 90}${mirror ? " mirror " + mirror : ""}`,
    )
    .join("\n");
  const levels = i % 2 === 0;
  const errors = start(`plan "双翼" {
    north ${bearing} height 3000 schedule rooms schedule fixtures
    component wing() {
      room id=r at (0,0) size ${w}x${h} label "${name}"
      wall id=w exterior thickness 200 { (0,0) (${w},0) }
      window id=v on w at 1000 width 900
      door id=d on w at 3000 width 900
      opening id=o on w at 5000 width 900
      furniture wc in r anchor left label ""
      furniture toilet in r anchor right
    }
    ${levels ? 'level 2 "楼上" { ' + body + ' } level -1 "地下" {room at (0,0) size 2000x3000}' : body}
  }`);
  expect("component.compile", errors, []);
  const d = describe(source);
  if (levels) {
    expect(
      "levels.order",
      d.levels?.map((l) => l.level),
      [-1, 2],
    );
    expect("levels.total", d.totals.floor_area_all_levels_m2, (6e6 + 2 * w * h) / 1e6);
    expect(
      "levels.lint",
      lint(source).every((w) => w.level === -1 || w.level === 2),
      true,
    );
  }
  const page = levels ? d.levels?.[1] : d;
  if (!page) continue;
  for (const [j, { id, x, y, q, mirror }] of frames.entries()) {
    const a = (q * Math.PI) / 2;
    const corners = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ].map(([u, v]) => {
      if (mirror === "x") u = -u;
      if (mirror === "y") v = -v;
      return [Math.round(x + Math.cos(a) * u - Math.sin(a) * v), Math.round(y + Math.sin(a) * u + Math.cos(a) * v)];
    });
    const X = corners.map((p) => p[0]),
      Y = corners.map((p) => p[1]);
    const r = page.rooms[j],
      v = page.windows[j];
    expect("bbox", r?.bbox, {
      x: Math.min(...X),
      y: Math.min(...Y),
      w: Math.max(...X) - Math.min(...X),
      h: Math.max(...Y) - Math.min(...Y),
    });
    expect(
      "room.name",
      [r?.id, r?.label, r?.component, page.schedule?.[j]?.name],
      [id + ".r", name, "wing", name || id + ".r"],
    );
    expect("area", [r?.area_m2, r?.net_area_m2], [(w * h) / 1e6, (w * (h - 100)) / 1e6]);
    expect("fixtures", page.schedule_fixtures?.[j], { room: id + ".r", family: "wc", count: 2 });
    for (const [k, row] of Object.entries({
      room: r,
      window: v,
      opening: page.openings[j],
      door: page.doors[j],
      fixture: page.furniture[2 * j],
    }))
      expect(k + ".instance", row?.instance ?? null, id);
    const normal = (q + (mirror === "y" ? 2 : 0)) % 4;
    const turn = Math.floor((bearing + 45) / 90) % 4;
    expect(
      "window.facing",
      [v?.facing, v?.facingPage],
      [compass[(normal + 4 - turn) % 4], turn ? compass[normal] : undefined],
    );
    expect(
      "defaults",
      [v?.sill, v?.sill_default, v?.head, page.doors[j]?.head, page.openings[j]?.head],
      [900, true, 2100, 2100, 3000],
    );
  }
}
// Arithmetic in half-grid units. Reference dimension 2k+1 always hits a tie for centered alignment.
for (let i = 0; i < 864; i++) {
  const g = [2, 10, 50, 100, 250, 500][i % 6],
    unit = () => g * (4 + random(60));
  const x = (random(301) - 150) * g,
    y = (random(301) - 150) * g;
  const w = 2 * unit() + g,
    h = 2 * unit() + g,
    a = 2 * unit(),
    b = 2 * unit();
  const dir = ["right-of", "left-of", "above", "below"][Math.floor(i / 6) % 4],
    horizontal = dir.endsWith("of");
  const mode = Math.floor(i / 24) % 4,
    gap = i % 2 ? unit() : 0;
  const align = (horizontal ? ["", "top", "middle", "bottom"] : ["", "left", "center", "right"])[mode];
  const errors = start(`plan "排布" {grid ${g}
    room id=r at (${x},${y}) size ${w}x${h}
    room id=n ${dir} r ${align ? "align " + align : ""} ${gap ? "gap " + gap : ""} size ${a}x${b}
  }`);
  expect("layout.compile", errors, []);
  const shift = mode < 2 ? 0 : mode === 2 ? 0.5 : 1;
  const X = horizontal ? x + (dir === "right-of" ? w + gap : -a - gap) : x + shift * (w - a);
  const Y = horizontal ? y + shift * (h - b) : y + (dir === "below" ? h + gap : -b - gap);
  const snap = (n) => (n === 0 ? 0 : Math.sign(n) * g * Math.floor((Math.abs(n) + g / 2) / g));
  expect("relation", describe(source).rooms[1]?.bbox, { x: snap(X), y: snap(Y), w: a, h: b });
}
// Range limit applies to the far corner too. No walls, so no stroke allowance.
for (let i = 0; i < 360; i++) {
  const w = 2000 + random(8000),
    h = 1800 + random(5000);
  const dist = 33554432 + [-1, 0, 1][i % 3],
    x = i % 2 ? -dist : dist - w;
  const errors = start(`plan "极限" {room at (${x},0) size ${w}x${h}}`);
  expect("model range", errors.includes("E_OUT_OF_RANGE"), dist > 33554432);
  if (dist <= 33554432) expect("at boundary", describe(source).rooms[0]?.bbox, { x, y: 0, w, h });
}
for (let i = 0; i < 288; i++) {
  const value = [-1, 0, 1, 99999, 100000, 100001][i % 6],
    w = 3000 + i;
  const errors = start(`plan "层高" {height ${value} room at (0,0) size ${w}x3000}`);
  expect("height", errors, value > 0 && value <= 100000 ? [] : ["E_HEIGHT_RANGE"]);
}
for (let i = 0; i < 300; i++) {
  const x = random(10000),
    w = 500 + random(500),
    overlap = [-1, 0, 1, 1.001, 2][i % 5];
  expect(
    "collision.compile",
    start(`plan "桌" {
    furniture desk at (${x},0) size ${w}x600 label ""
    furniture desk at (${x + w - overlap},0) size 800x600 label "桌子"
  }`),
    [],
  );
  expect(
    "collision",
    lint(source).some((d) => d.code === "W_FURNITURE_OVERLAP"),
    overlap > 1,
  );
}
// Decimal tie oracle: units here are thousandths of a mm, all operands exact integers.
// Sample 40 decimal pitches and both signs, at the tie and one micron on either side.
for (let j = 0; j < 40; j++)
  for (const n of [1, 3, 7, 13, 19, 29])
    for (const sign of [1, -1])
      for (const delta of [-1, 0, 1]) {
        const pitch = 100000 + 200 * j,
          magnitude = (n * pitch) / 2 + delta;
        const x = (sign * magnitude) / 1000,
          side = (30 * pitch) / 1000;
        const want = sign * Math.floor((2 * magnitude + pitch) / (2 * pitch)) * pitch + 0;
        const errors = start(`plan "半格" {grid ${pitch / 1000} room at (${x},0) size ${side}x${side}}`);
        expect("decimal.compile", errors, []);
        const r = describe(source).rooms[0];
        expect("snapped microns, offset " + delta, Math.round(r?.bbox.x * 1000) + 0, want);
      }
console.log({ inputs: inputs.size, assertions });
for (const [k, v] of failures) console.log(k, JSON.stringify(v));
