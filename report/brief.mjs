import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { runCli } from "../src/cli/run.ts";
import { validateIntent } from "../src/index.ts";
import { counter, random, plan, cli, read } from "./common.mjs";

const rand = random(2305),
  counts = counter(),
  bit = () => !!rand(2);
const dir = mkdtempSync("report/.brief-"),
  file = dir + "/brief.json";
const seen = new Set();
async function run(s, brief, verb) {
  writeFileSync(file, JSON.stringify(brief));
  const args = verb === "score" ? ["score", "-", "--brief", file] : ["validate", "-", "--intent", file, "--feedback"];
  let out = "",
    err = "";
  const exit = await runCli([...args, "--json", "--quiet"], {
    readStdin: () => Buffer.from(s),
    stdout: {
      write: (x) => {
        out += x;
      },
    },
    stderr: {
      write: (x) => {
        err += x;
      },
    },
    cwd: () => process.cwd(),
    env: {},
  });
  assert(out && (verb === "score" ? exit === 0 : [0, 2].includes(exit)), s + err);
  return { exit, ...JSON.parse(out) };
}
const codes = [
  "ROOM_COUNT",
  "ROOM_MISSING",
  "ROOM_AREA",
  "NO_WINDOW",
  "ROOM_MISSING",
  "FIXTURE_COUNT",
  "TOTAL_AREA",
  "GROSS_AREA",
  "ROOM_DIMENSION",
  "ROOM_DIMENSION",
  "ROOM_DIMENSION",
  "ROOM_DIMENSION",
  "NOT_ADJACENT",
  "UNREACHABLE",
];
let checks = 0,
  trialDoors = 0;
try {
  for (let i = 0; i < 320; i++) {
    // Two tiled rectangles. Widths and height are in 100 mm units.
    const w = 30 + (i % 10),
      b = 32 + (Math.floor(i / 10) % 8),
      h = 40 + Math.floor(i / 80);
    const n = rand(4),
      north = ["up", "right", "down", "left"][n],
      top = ["N", "W", "S", "E"][n];
    const street = bit(),
      bright = bit(),
      linked = bit(),
      enter = bit(),
      pan = bit();
    const lines = [
      "north " + north,
      street ? "site { street north }" : "",
      "room id=a at (0,0) size " + w * 100 + "x" + h * 100 + ' label "Bedroom"',
      "room id=b at (" + w * 100 + ",0) size " + b * 100 + "x" + h * 100 + ' label "Kitchen"',
      "walls from rooms exterior 200 partition 100",
      linked ? "door between a and b at center width 800" : "",
      enter ? "door on a.bottom at center width 800" : "",
      bright ? "window on a.top at center width 900" : "",
      pan ? "furniture toilet at (" + (w * 100 + 400) + ",500) size 500x600" + (bit() ? " in b" : "") : "",
    ];
    const s = plan(lines.filter(Boolean).join("\n"));
    const easy = i % 5 === 0,
      delta = () => (easy ? 0 : rand(3) - 1);
    const target = 2 + delta(),
      area = w * h,
      gross = (w + b - 2) * (h - 2),
      total = (w + b) * h;
    const min = area + delta(),
      floor = total + delta(),
      cap = gross + delta();
    const facing = easy ? top : [top, "N", "street", "back"][rand(4)];
    const noSite = !street && facing.length > 1;
    const letter = facing === "street" ? "N" : facing === "back" ? "S" : facing;
    const need = easy ? Number(bright) : 1,
      wc = easy ? Number(pan) : rand(2);
    const clear = Math.min(w * 100 - 150, h * 100 - 200);
    const minW = w * 100 + delta(),
      maxH = h * 100 + delta(),
      minClear = clear + delta();
    const diff = easy ? 0 : rand(3),
      tol = rand(2);
    const source = "brief";
    const it = {
      rooms: target,
      roomsInclude: [
        { concept: "bedroom", areaM2: { min: min / 100, source }, windows: { min: need, facing } },
        { concept: "kitchen", fixtures: [{ category: "wc", min: wc, max: wc }] },
      ],
      totalAreaM2: { min: floor / 100, source },
      grossInternalAreaM2: { max: cap / 100, source },
      roomDimensions: [
        {
          room: "a",
          widthMm: { min: minW, source },
          depthMm: { max: maxH, source },
          clearSpanMm: { min: minClear, source },
          sizeMm: { w: h * 100, h: w * 100 + diff, tolerance: tol, source },
        },
      ],
      adjacency: { requiredEdges: { bedroom: ["kitchen"] }, source },
      reachable: true,
    };
    const truth = [
      target === 2,
      true,
      area >= min,
      !noSite && Number(bright && letter === top) >= need,
      true,
      Number(pan) === wc,
      total >= floor,
      gross <= cap,
      w * 100 >= minW,
      h * 100 <= maxH,
      clear >= minClear,
      diff <= tol,
      linked,
      enter && linked,
    ];
    const expected = truth
      .map((pass, j) =>
        pass ? null : "E_INTENT_" + (j === 3 && noSite ? "NO_SITE" : j === 13 && !enter ? "NO_DOOR" : codes[j]),
      )
      .filter(Boolean);
    const label = s + JSON.stringify(it);
    const result = validateIntent(s, it);
    assert.deepEqual(
      result.assertions.map((a) => a.pass),
      truth,
      label + JSON.stringify(result.assertions.map((a) => a.detail)),
    );
    checks += truth.length;
    const ok = truth.slice(0, 12).every(Boolean),
      num = truth.filter(Boolean).length;
    const v = await run(s, it, "validate"),
      score = await run(s, it, "score");
    assert.equal(v.exit, ok ? 0 : 2, label);
    assert.equal(score.score, Math.round((num * 10000) / truth.length) / 10000, label);
    const byGroup = {
      rooms: target === 2 ? 1 : 0.5,
      labels: [1, 3, 4, 5].filter((j) => truth[j]).length / 4,
      area: [2, 6, 7, 8, 9, 10, 11].filter((j) => truth[j]).length / 7,
      adjacency: truth.slice(12).filter(Boolean).length / 2,
    };
    for (const r of [v.intent, score]) {
      assert.deepEqual(r.subscores, byGroup, label);
      assert.deepEqual([r.ok, r.satisfied, r.total], [ok, num, truth.length], label);
      assert.deepEqual(
        r.violations.map((x) => x.code),
        expected,
        label,
      );
      for (const c of expected) seen.add(c);
    }
    let missingWidth = false;
    for (const msg of v.intent.feedback ?? []) {
      const hint = msg.match(/`(door between [^`]+)`/)?.[1];
      if (hint) {
        const after = validateIntent(plan(lines.join("\n") + "\n" + hint), it);
        assert(after.assertions[12].pass, label);
        trialDoors++;
      }
      // Only try the example when the top edge actually has the requested direction.
      if (!bright && letter === top && !noSite && msg.includes("window on <wall> at <pos>")) {
        const line = msg
          .match(/`(window on [^`]+)`/)[1]
          .replace("<wall>", "a.top")
          .replace("<pos>", "center");
        const edit = (tail) => validateIntent(plan(lines.join("\n") + "\n" + line + tail), it);
        missingWidth = edit("").diagnostics.some((d) => d.severity === "error" && d.message.includes("width"));
        assert(edit(" width 900").assertions[3].pass);
      }
    }
    counts.add(s, missingWidth && "J");
  }
  for (let i = 0; i < 64; i++) {
    const s = plan("room id=a at (0,0) size 0x" + (3000 + i));
    const it = { rooms: 0 };
    const v = await run(s, it, "validate"),
      r = await run(s, it, "score");
    assert(v.exit === 2 && !r.ok && !r.scope.holds && v.diagnostics.some((d) => d.code === "E_ROOM_SIZE"));
    counts.add(s, r.satisfied > 0 && "K");
  }
  for (let i = 0; i < 32; i++) {
    const w = 2000 + i;
    const s = plan("room id=a at (0,0) size " + w + "x4000");
    const max = 8 + rand(2),
      r = await run(s, { totalAreaM2: { max, source: "cap" } }, "score");
    assert.equal(r.ok, 4 * w <= max * 1000);
    counts.add(s, (r.subscores.rooms !== null || r.subscores.labels !== null) && "L");
  }
} finally {
  unlinkSync(file);
  rmdirSync(dir);
}
console.log(counts.result(), { checks, trialDoors, codes: [...seen].sort() });
const raw = read("window.arch"),
  add = (width) => raw.replace("}", "  window on a.top at center" + width + "\n}");
const args = "validate - --intent report/window.json --feedback";
for (const s of [raw, add(""), add(" width 900")]) {
  const v = cli(args, s);
  console.log(
    "J",
    v.ok,
    v.intent.feedback,
    v.diagnostics.filter((d) => d.severity === "error").map((d) => [d.code, d.message]),
  );
}
console.log("K", cli("validate report/broken.arch --intent report/zero.json").intent);
console.log("K score", cli("score report/broken.arch --brief report/zero.json"));
console.log("L", cli("score report/window.arch --brief report/only.json").subscores);
console.log("no site", cli("validate report/window.arch --intent report/site.json").intent.scope);
