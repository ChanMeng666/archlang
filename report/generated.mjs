// Run from the checkout after npm run build. No imports from the compiler.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";

const cli = resolve("dist/cli.js");
const run = promisify(execFile);
const hash = (text) => createHash("sha256").update(text).digest("hex");
const eq = assert.deepEqual;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " != " + b);
const seed = 7012026;
let state = seed;
const random = (n) => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
};

// Reflect in local coordinates, rotate clockwise in a y-down frame, then translate.
function bounds(w, h, turn, axis) {
  const points = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ].map(([x, y]) => {
    if (axis === "x") x = -x;
    if (axis === "y") y = -y;
    for (let i = 0; i < turn; i++) [x, y] = [-y, x];
    return [x + 20000, y + 5000];
  });
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function generate(i) {
  const n = Math.floor(i / 8),
    group = i % 8;
  const name = "家" + i,
    label = n % 2 ? "卧室" : "";
  const w = (2 + random(6)) * 1000,
    h = (2 + random(6)) * 1000,
    area = (w * h) / 1e6;
  const x = (1 + random(71)) * 100,
    y = (1 + random(42)) * 100;
  const axis = ["x", "y", ""][Math.floor(n / 4) % 3],
    turn = n % 4;
  const waste = [0, 100, 25, 50][Math.floor(n / 3) % 4];
  const single = (x, y, w, h) => `plan "${name}" { room id=r at (${x},${y}) size ${w}x${h} label "${label}" }`;
  const src = single(-x, y, w, h);
  const house = `plan "${name}" {
  component pod() { room id=r at (0,0) size ${w}x${h} label "${label}" }
  level -1 "底" {
    place pod() as a at (0,0)
    place pod() as b at (20000,5000) rotate ${turn * 90}${axis ? " mirror " + axis : ""}
  }
  level 2 "顶" { room id=z at (0,0) size ${h}x${w} label "楼上" }
}`;
  const job = (source, args, status, check) => ({ i, group, source, args: args.split(" "), status, check });
  switch (group) {
    case 0:
      return job(house, "describe - --level=-1 --room b.r --select rooms,totals --json", 0, (j) => {
        eq([j.ok, j.plan, j.filtered, j.selected_level, j.selected_rooms], [true, name, true, -1, ["b.r"]]);
        eq([j.rooms.length, j.rooms[0].id, j.rooms[0].label], [1, "b.r", label]);
        eq(j.rooms[0].bbox, bounds(w, h, turn, axis));
        eq([j.totals.rooms, j.totals.floor_area_m2], [2, area * 2]);
        assert(!("levels" in j));
      });
    case 1:
      return job(house, "takeoff - --json --waste=" + waste, 0, (j) => {
        eq(j.ok, true);
        eq(
          j.levels.map((l) => l.level),
          [-1, 2],
        );
        for (const { level, quantities: q } of j.levels) {
          const count = level === 2 ? 1 : 2;
          eq([q.rooms.length, q.floor_area_net_m2, q.waste_pct], [count, area * count, waste]);
          near(q.floor_area_with_waste_m2, (area * count * (100 + waste)) / 100);
          for (const r of q.rooms)
            eq([r.perimeter_centreline_mm, r.area_centreline_m2, r.area_net_m2], [2 * (w + h), area, area]);
        }
      });
    case 2:
      return job(
        house,
        "compile - " +
          (n % 2 ? "--json=brief" : "--json") +
          " -f " +
          ["svg", "json", "txt", "dxf"][Math.floor(n / 2) % 4],
        0,
        (j) => {
          eq([j.ok, j.written, "summary" in j], [true, false, !(n % 2)]);
          eq(
            j.pages.map((p) => p.level),
            [-1, 2],
          );
          for (const p of j.pages) assert(p.bytes > 0 && !("output" in p));
          if (!(n % 2)) eq(j.summary.totals.floor_area_all_levels_m2, 3 * area);
        },
      );
    case 3: {
      const k = [0.01, 0.5, 2, 100][n % 4];
      const out = single(-x * k, y * k, w * k, h * k);
      return job(src, "transform - --scale=" + k + " --dry-run --json", 0, (j) => {
        eq([j.ok, j.wrote, j.source], [true, false, out]);
        eq([j.source_hash, j.output_hash], [hash(src), hash(out)]);
      });
    }
    case 4: {
      const edge = 33554432 + [0, 1, -1][n % 3];
      const left = n % 2 ? -edge : edge - w;
      const ok = edge <= 33554432;
      return job(single(left, y, w, h), "describe - --select rooms --json", ok ? 0 : 2, (j) => {
        eq(j.ok, ok);
        if (ok) eq(j.rooms[0].bbox.x, left);
        else {
          eq(j.error_kind, "source");
          assert(j.diagnostics.some((d) => d.code === "E_OUT_OF_RANGE"));
        }
      });
    }
    case 5: {
      const locked = n % 2 === 1;
      const input = src.replace("{ room", "{ let W = " + w + "\n room").replace("size " + w + "x", "size W x ");
      return job(input, "impact - --json --set W=" + (w + 1000) + (locked ? " --lock r" : ""), locked ? 2 : 0, (j) => {
        eq(j.ok, !locked);
        eq([j.changed[0].id, j.changed[0].change, j.changed[0].area_m2.delta], ["r", "resized", h / 1000]);
        if (locked) eq([j.lock.ok, j.lock.violations[0].code], [false, "E_LOCKED_ELEMENT_CHANGED"]);
      });
    }
    case 6:
      return job(
        src.replace("room id", "nonsense id"),
        (n % 2 ? "validate" : "lint") + " - --json --code W_ROOM_OVERLAP --severity warning",
        2,
        (j) => {
          eq([j.ok, j.filtered, j.diagnostics], [false, true, []]);
          assert(j.total_diagnostics > 0);
        },
      );
    case 7: {
      const options = [
        "--theme dark -f txt",
        "--view iso --level 2",
        "--combine-levels --level 2",
        "--annotate -f pdf",
        "--overlay whoops",
        "--combine-levels -f dxf",
        "--accessible -f json",
        "-o -",
        "--jsn",
        "--json=no",
        "--view axon --annotate",
        "--level=",
      ];
      return job(house, "compile - --json " + options[n % options.length], 3, (_j, err, out) => {
        eq(out, "");
        assert(err.includes("error:"));
      });
    }
  }
}

const cases = Array.from({ length: 2048 }, (_, i) => generate(i));
eq(new Set(cases.map((c) => c.source)).size, 2048);
const tasks = process.argv.length > 2 ? process.argv.slice(2).map((i) => cases[Number(i)]) : cases;
const cwd = mkdtempSync(resolve("report/.generated-"));
const counts = Array(8).fill(0),
  failed = Array(8).fill(0);
let next = 0;
async function worker() {
  while (next < tasks.length) {
    const c = tasks[next++];
    let code = 0,
      stdout = "",
      stderr = "";
    try {
      const child = run(process.execPath, [cli, ...c.args], {
        cwd,
        timeout: 10000,
        maxBuffer: 4 * 1024 * 1024,
        killSignal: "SIGKILL",
      });
      child.child.stdin.on("error", () => {});
      child.child.stdin.end(c.source);
      ({ stdout, stderr } = await child.catch((e) => {
        code = e.signal || e.code;
        return e;
      }));
      eq(code, c.status);
      c.check(stdout ? JSON.parse(stdout) : undefined, stderr, stdout);
    } catch (e) {
      if (failed[c.group]++ < 2 || tasks.length < 20)
        console.error(c.i, c.args, c.source, e.message, code, stderr?.slice(0, 300), stdout?.slice(0, 350));
    }
    counts[c.group]++;
    if (counts.reduce((a, b) => a + b) % 512 === 0) console.log({ counts, failed });
  }
}
try {
  await Promise.all(Array.from({ length: 4 }, worker));
  eq(readdirSync(cwd), []);
  console.log({ seed, total: tasks.length, counts, failed });
  if (failed.some(Boolean)) process.exitCode = 1;
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
