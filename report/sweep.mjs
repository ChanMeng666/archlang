// From the repository root after npm run build:
// timeout 120s node --max-old-space-size=512 report/sweep.mjs
// Add --examples for the first failing source and projection of each kind.
import { compile, describe, lint } from "../dist/index.js";
import { isDeepStrictEqual } from "node:util";

let seed = 0x130013;
function random(n) {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return Math.floor((seed * n) / 2 ** 32);
}
const pick = (a) => a[random(a.length)];
const count = {},
  diff = {},
  examples = {},
  seen = new Set();
let comparisons = 0,
  slowest = 0,
  source,
  issues,
  desc,
  group;
function eq(name, actual, expected) {
  comparisons++;
  if (isDeepStrictEqual(actual, expected)) return;
  diff[name] = (diff[name] ?? 0) + 1;
  examples[name] ??= { source, actual, expected };
}
const has = (name, level) => issues.some((d) => d.code === "W_" + name && (level == null || d.level === level));
const near = (name, x, mm) => eq(name, Number.isFinite(x) && Math.abs(x - mm) <= 0.00050001 ? mm : x, mm);
function test(family, body, facts, inspect, options = {}) {
  group = family;
  source = `plan "楼梯" {\n${body}\n}`;
  if (seen.has(source)) return;
  seen.add(source);
  count[group] = (count[group] ?? 0) + 1;
  const start = performance.now();
  try {
    desc = describe(source, { facts });
    issues = lint(source, options);
    if (!desc.ok || issues.some((x) => x.severity === "error")) {
      eq(
        group + " resolution",
        [...desc.diagnostics, ...issues].filter((d) => d.severity === "error"),
        [],
      );
      return;
    }
    inspect();
  } catch (e) {
    eq(group + " exception", String(e.stack), null);
  } finally {
    slowest = Math.max(slowest, performance.now() - start);
  }
}
const frame = (i) => `rotate ${(i % 4) * 90}${i & 4 ? " mirror x" : ""}`;
const names = ["地下室", "夹层", "阁楼"];
const shell = "wall exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }";

// Two instances on each stop, authored in climbing order. Count the risers
// explicitly, including the step off a terminal fan. Compute the first flight's
// entry by transforming the outward unit normal, independently of the bbox.
for (let i = 0; i < 512; i++) {
  const w = pick([800, 900, 1000, 1200]),
    r = 2 + random(11),
    s = 2 + random(10);
  const a = (r - 1) * pick([220, 250, 280, 310]),
    b = (s - 1) * pick([220, 260, 300]);
  const terminal = i % 3 === 1,
    fan = i % 3 === 0 ? 0 : 2 + random(7);
  const k = terminal ? r + fan : r + s + Math.max(0, fan - 1);
  const skip = i % 5 === 0,
    half = skip ? 500 + random(950) : 0;
  const h = 1500 + random(2200),
    rise = h + half;
  const block = (dir) => `stair id=s dir ${dir} width ${w} {
    flight at (0,${w}) size ${w}x${a} risers ${r}
    landing at (0,0) size ${w}x${w}${fan ? " winders " + fan : ""} ${terminal ? "turn right" : `\n    flight at (${w},0) size ${b}x${w} risers ${s}`}
  }`;
  const place = (c) => `place ${c}() as a at (0,0) ${frame(i)}
  place ${c}() as b at (10000,0) ${frame(i ^ 4)}`;
  test(
    "turns",
    `datum level 3
  component lower() { ${block("up")} }
  component upper() { ${block("down")} }
  level -2 "${names[0]}" height ${h} { ${place("lower")} }
  ${skip ? `level 0 "夹层" height ${half} { }` : ""}
  level 3 "阁楼" { ${place("upper")} }`,
    ["stairs"],
    () => {
      eq(
        "two shafts",
        desc.vertical.connections.map((c) => [c.id, c.levels]),
        [
          ["a.s", [-2, 3]],
          ["b.s", [-2, 3]],
        ],
      );
      eq("matching blocks", has("SHAFT_FOOTPRINT_MISMATCH"), false);
      eq("datum", desc.heights.elevation, -rise);
      for (const [j, v] of desc.verticals.entries()) {
        const f = desc.stairs.find((t) => t.id === v.id),
          l = f.landings[0];
        eq("riser counts", [f.risers, l.after_riser, l.risers], [k, r, terminal ? fan : Math.max(0, fan - 1)]);
        near("riser height", f.riser_mm, rise / k);
        if (skip) eq("omitted level", l.level_omitted, "skips-storey");
        else near("landing level", l.level_mm, (-rise * (k - r)) / k);
        if (fan) near("arc going", l.walking_line_going_mm, (Math.PI * w) / (4 * fan));
        eq("turn", v.turn, ((i >> 2) ^ j) & 1 ? "left" : "right");
        eq("entry", v.flights[0].entry, ["bottom", "left", "top", "right"][i % 4]);
        eq(
          "runs",
          v.flights.map((x) => x.run_mm),
          terminal ? [a] : [a, b],
        );
      }
      // Maximum count at 220 mm going, including the last step.
      const credit = fan ? Math.min(fan, Math.floor((Math.PI * w) / 880)) : 1;
      const capacity = Math.floor(a / 220) + (terminal ? 0 : Math.floor(b / 220)) + credit + 1;
      eq("goings", has("STAIR_TOO_STEEP"), rise > 220 * capacity);
      eq("drawn rise", has("STAIR_RISER_TOO_HIGH"), rise <= 220 * capacity && rise > 220 * k);
    },
  );
}

// A true opening covers x=[0,w] throughout the flight. A side extension
// changes direction at the probe or 1 mm later. Also test partial openings.
// In the skipped case 2800/280=10 treads and 11 equal rises of 200 mm.
// The fifth rise reaches the intermediate floor 4 treads from the foot.
for (let i = 0; i < 640; i++) {
  const x = 100 + random(1000),
    y = 1200 + random(400),
    w = 800 + random(401),
    swap = i % 2,
    pass = i % 4 >= 2;
  const p = (a, b) => (swap ? `(${b},${a})` : `(${a},${b})`);
  const box = (a, b, u, v) => `at ${p(a, b)} size ${swap ? v : u}x${swap ? u : v}`;
  const run = box(x, y, w, 2800);
  const seam = y + 1 + (pass ? 2800 - 4 * 280 : 0);
  const mode = (i >> 2) % 5,
    z = seam + (mode === 1 ? 1 : 0);
  const hole =
    mode < 2
      ? `void polygon ${p(x, y)} ${p(x + w, y)} ${p(x + w, z)} ${p(x + w + 300, z)} ${p(x + w + 300, y + 2800)} ${p(x, y + 2800)}`
      : mode === 2
        ? ""
        : `void ${box(x, y, w - (mode === 3 ? 0 : 2), 2800)}`;
  const floor = `room at (0,0) size 6000x6000 label "${i % 3 ? "厅" : ""}"\n${hole}`;
  test(
    pass ? "through slab" : "head opening",
    `level -3 height ${pass ? 1000 : 2200} { stair id=s ${run} dir up }
  ${pass ? `level -1 height 1200 { ${floor} }` : ""}
  level 2 { stair id=s ${run} dir down
  ${pass ? "" : floor} }`,
    ["stairs"],
    () => {
      eq(group + " coverage", has("STAIR_NO_VOID", pass ? -1 : 2), mode === 2 || mode === 4);
      eq("11 rises", desc.stairs[0].riser_mm, 200);
      if (mode < 2)
        eq("well area", desc.levels[1].voids[0].area_m2, Math.round((w * 2800 + 300 * (y + 2800 - z)) / 10000) / 100);
    },
  );
}

// Shaft displacement at 0, 1 mm and either side of the 50% boundary.
// Decimal tenths are represented as integer counts in the oracle.
for (let i = 0; i < 480; i++) {
  const lift = i % 3 === 0,
    kind = ["elevator", "escalator", "stair"][i % 3];
  const t = 1000 + random(4000),
    x = t / 10,
    w = 2 * (400 + random(301)),
    mode = ((i / 3) | 0) % 6;
  const dx = [0, 1, w / 2 - 1, w / 2, w / 2 + 1, 0][mode];
  const lo = mode === 5 ? `${(t - 1001) / 10} + 100.1` : x;
  const run = (a, dir) => `${kind} id=e at (${a},0) size ${w}x3000${lift ? "" : " dir " + dir}`;
  test(
    kind,
    `level -5 { ${run(lo, "up")} }
  level 0 { }
  level 7 { ${run((t + 10 * dx) / 10, "down")} }`,
    [],
    () => {
      eq(
        kind + " " + (mode === 5 ? "decimal" : mode === 3 ? "half" : "other"),
        has("SHAFT_FOOTPRINT_MISMATCH"),
        lift ? dx !== 0 : 2 * dx > w,
      );
      eq("stop order", desc.vertical.connections[0].levels, [-5, 7]);
      eq("matched", has("STAIR_UNMATCHED"), false);
    },
  );
}

// Gable, ridge y=4000, outer wall faces y=-100 and 8100. At 45 degrees,
// every horizontal mm from that face contributes exactly 1 mm of rise.
// Move the step between both slopes and the three sides of both thresholds.
for (let i = 0; i < 600; i++) {
  const drop = 2200 + random(900),
    past = i % 2,
    delta = [-1, 0, 1][(i >> 1) % 3];
  const h = past ? -1 + delta : 2000 + delta,
    d = 300 + random(past ? 1200 : 2750);
  const eaves = h + drop - d - 100,
    w = 600 + random(301),
    y = i & 8 ? 8000 - d - w : d;
  const cap = pick([null, 1800, 2000, 2500]);
  const pos = `at (1400,${y}) size 3300x${w}`;
  test(
    "gable",
    `level -1 height ${drop} {
  ${shell}
  roof overhang 300 ridge x pitch 45 eaves ${eaves}
  stair id=s ${pos} dir up }
  level 1 ${cap ? `height ${cap + 200}` : ""} { stair id=s ${pos} dir down }
  ${cap ? "level 2 slab 200 { }" : ""}`,
    ["stairs"],
    () => {
      const u = desc.levels[1].stairs[0].under_roof;
      const a = Math.max(0, Math.min(h, cap ?? Infinity));
      eq("heights", [u?.head_at_most_mm, u?.flight_at_most_mm], [a, a]);
      eq("past threshold", has("STAIR_PAST_ROOF"), h < -1);
      eq("low threshold", has("STAIR_HEADROOM_LOW"), h >= -1 && h < 2000);
      if (h < -1) eq("past distance", u?.past_mm, -h);
    },
  );
}

// Exact integrals for a symmetric 1:1 lining. Compute occupied strip areas,
// subtract the union of two intersecting holes by inclusion-exclusion.
// 100 mm increments make all areas exact multiples of 0.01 square metres.
for (let i = 0; i < 320; i++) {
  const low = 500 + 100 * random(10),
    cap = pick([999, 1000, 1001, 1999, 2000, 2001, 2500]);
  const x = 500 + 100 * random(40),
    y = 100 + 100 * random(48),
    slab = 100 + random(201);
  const area = (t) => {
    if (cap < t) return 0;
    const edge = 100 + Math.max(0, t - low);
    const depth = (a, b) => Math.max(0, Math.min(8000 - edge, b) - Math.max(edge, a));
    return (
      (7800 * (8000 - 2 * edge) -
        1000 * depth(y, y + 1500) -
        1200 * depth(y + 500, y + 2000) +
        500 * depth(y + 500, y + 1500)) /
      1e6
    );
  };
  test(
    "bands",
    `datum level 2
  level -1 height ${cap + slab} {
  ${shell}
  roof overhang 300 ridge x pitch 45 eaves 1800 ceiling ${low} slope 1
  room id=h at (0,0) size 8000x8000 label ""
  void at (${x},${y}) size 1000x1500
  void at (${x + 500},${y + 500}) size 1200x1500 }
  level 2 slab ${slab} { }`,
    ["headroom"],
    () => {
      const room = desc.headroom.rooms[0];
      eq("derived cap", desc.heights.clear_height, cap);
      near("floor", room.floor_m2, area(0));
      near("upper", room.bands?.from_2_m2, area(2000));
      near("middle", room.bands?.from_1_to_2_m2, area(1000) - area(2000));
      near("lower", room.bands?.under_1_m2, area(0) - area(1000));
    },
  );
}

// Micrometres, including an exact tie, a difference of one, and zero clear.
for (let i = 0; i < 256; i++) {
  const h = 1900000 + random(1800000),
    j = i % 8;
  const slab = j > 4 ? h + (j - 6) : 100000 + random(300000);
  const written = j < 3 ? h - slab + j - 1 : null;
  test(
    "slabs",
    `datum level 0
  level -7 height ${h / 1000} ${written ? `clear ${written / 1000}` : ""} { }
  level 0 slab ${slab / 1000} { }`,
    [],
    () => {
      const codes = desc.diagnostics.map((x) => x.code);
      eq("mismatch", codes.includes("W_CLEAR_HEIGHT_MISMATCH"), j === 0 || j === 2);
      eq("too thick", codes.includes("W_STOREY_TOO_LOW"), slab >= h);
      eq("clear", desc.heights.clear_height, slab >= h ? undefined : (written ?? h - slab) / 1000);
      eq("elevation", desc.heights.elevation, -h / 1000);
    },
  );
}

// Replay exactly the size edit on an unobstructed shaft and check both
// inequalities from the edited source dimensions under four rule profiles.
let replayed = 0;
for (let i = 0; i < 256; i++) {
  const h = 2400 + random(1600),
    length = 1200 + random(800);
  const body = `level -1 height ${h} { stair id=s at (0,0) size 900x${length} dir up }
  level 2 { stair id=s at (0,0) size 900x${length} dir down }`;
  const [profile, max, g, p] = [
    [null, 220, 220, null],
    ["cn-residential-advisory", 200, 220, null],
    ["us-residential-advisory", 196.85, 254, null],
    ["uk-residential-advisory", 220, 220, 0.9004],
  ][i % 4];
  const options = profile ? { profile } : {};
  test(
    "redraw",
    body,
    ["stairs"],
    () => {
      const warning = issues.find((d) => /W_STAIR_(RISER_TOO_HIGH|TOO_STEEP)/.test(d.code));
      const match = warning?.hints?.join(" ").match(/to `size 900x(\d+)`/);
      if (!match) return;
      const to = Number(match[1]),
        drawn = 1 + Math.floor((to + 140) / 280);
      const n = Math.ceil(h / max),
        minRun = (n - 1) * Math.max(g, p ? h / n / p : 0);
      eq("hint constraints", to >= minRun && 220 * drawn >= h, true);
      const edited = source.replaceAll("900x" + length, "900x" + to);
      replayed++;
      eq(
        "hint replay",
        lint(edited, options)
          .filter((d) => /^(E_|W_STAIR_|W_SHAFT_)/.test(d.code))
          .map((d) => d.code),
        [],
      );
    },
    options,
  );
}

// One room per level. Only the basement has an exterior door. Each link
// reaches the next room, except a down-only escalator or an absent link.
// As a separate path, the elevator can go directly from -2 to 4.
for (let i = 0; i < 192; i++) {
  const levels = [-2, 0, 4],
    x = 1000 + random(500),
    direct = i % 3 === 0;
  const kind = [0, 1].map((k) => Math.floor(i / (3 * 5 ** k)) % 5);
  const link = (k, l) => {
    const type = kind[k],
      at = `id=s${k} at (${x + 2000 * k},1600) size 900x2400`;
    if (type === 0) return "";
    if (type === 1) return "elevator " + at;
    if (type === 2) return `stair ${at} dir ${l === k ? "up" : "down"}`;
    return `escalator ${at} dir ${type === 3 ? "up" : "down"}`;
  };
  const road = kind.map((n) => n > 0 && n !== 4);
  const high = direct || road.every(Boolean);
  const mid = road[0] || (high && [1, 2, 4].includes(kind[1]));
  const reachable = [true, mid, high];
  const body = levels
    .map(
      (n, l) => `level ${n} "${names[l]}" {
  room id=h at (0,0) size 8000x6000 label "${l === 1 ? "" : names[l]}"
  ${l === 0 ? "wall id=m exterior thickness 200 { (0,6000) (8000,6000) }\ndoor on m at 3000 width 900" : ""}
  ${l === 0 ? "" : link(l - 1, l)}
  ${l === 2 ? "" : link(l, l)}
  ${direct && l !== 1 ? "elevator id=e at (5600,2000) size 1300x1600" : ""}
  }`,
    )
    .join("\n");
  test("network", body, [], () => {
    eq(
      "rooms",
      desc.levels.map((l) => l.access.rooms[0].reachable),
      reachable,
    );
    if (direct || kind.some(Boolean))
      eq(
        "levels",
        desc.vertical.reachable_levels,
        levels.filter((_, l) => reachable[l]),
      );
    eq(
      "entrance",
      levels.map((n) => !has("NO_ENTRANCE", n)),
      reachable,
    );
  });
}

// Doors at a level landing. Negative elevations and zero, one or two
// intervening storeys. Vary the frame and the proportion of rise.
for (let i = 0; i < 192; i++) {
  const h = 1800 + random(1200),
    j = i % 3,
    f = 4 + random(5),
    g = 4 + random(6);
  const rise = h + (j > 0 ? 1150 : 0) + (j > 1 ? 850 : 0);
  const stair = (dir) => `stair id=s dir ${dir} width 1000 {
    flight at (0,1000) size 1000x1800 risers ${f}
    landing at (0,0) size 1000x1000
    flight at (1000,0) size 1800x1000 risers ${g} }`;
  test(
    "landing door",
    `datum level 2
  component lower() {
  wall id=m exterior thickness 200 { (-500,-100) (1500,-100) }
  ${stair("up")}
  door id=d at (500,-100) width 800 wall m on s.landing }
  component upper() { ${stair("down")} }
  level -3 height ${h} { place lower() as a at (0,0) ${frame(i)} }
  ${j > 0 ? "level -1 height 1150 { }" : ""}
  ${j > 1 ? "level 0 height 850 { }" : ""}
  level 2 { place upper() as a at (0,0) ${frame(i)} }`,
    ["stairs"],
    () => {
      const door = desc.doors[0];
      eq("door link", door.on, { stair: "a.s", landing: 1 });
      near("sill", door.sill, (rise * f) / (f + g));
      near("head", door.head, 2100 + (rise * f) / (f + g));
      near("door datum", door.level, (-rise * g) / (f + g));
    },
  );
}

// Syntax and validation, deliberately kept separate from valid geometry.
let probes = 0;
for (let i = 0; i < 16; i++) {
  const p = `(${i * 100},0)`;
  for (const [line, expected] of [
    [`ramp at ${p} size 3000x1000 dir up`, "E_PARSE"],
    [`stair arc ${p} (2000,500) dir up`, "E_PARSE"],
    [`stair at ${p} size 1000x308140 dir up`, "E_RUN_TOO_LONG"],
    [`stair at ${p} size 1000x308139 dir up`, null],
    [`stair at ${p} size 1000x3000 dir up width 1001`, "E_STAIR_WIDTH"],
    [`escalator at ${p} size 1000x33554433 dir down`, "E_OUT_OF_RANGE"],
    [`void polygon ${p} (2000,100) (2000,3000) (0,3000)`, "E_VOID_POLY"],
    [`level -1 height ${100001 + i} { }`, "E_HEIGHT_RANGE"],
    ...[1, 2, 1101, 1102].map((k) => [
      `stair dir up width 1000 {
      flight at (${i},1000) size 1000x1500 risers ${k}
      landing at (${i},0) size 1000x1000 winders 2 turn left }`,
      k === 1 || k === 1102 ? "E_STAIR_PIECES" : null,
    ]),
  ]) {
    source = `plan "边界" { ${line} }`;
    probes++;
    try {
      const errors = compile(source)
        .diagnostics.filter((d) => d.severity === "error")
        .map((d) => d.code);
      eq("validation", expected ? errors.includes(expected) : errors.length === 0, true);
    } catch (e) {
      eq("compile exception", String(e.stack), null);
    }
  }
}
console.log({ replayed, probes });
console.log({
  count,
  unique: seen.size,
  comparisons,
  diff,
  slowestMs: Math.round(slowest),
  peakRssMiB: Math.round(process.resourceUsage().maxRSS / 1024),
});
if (process.argv.includes("--examples")) console.log(JSON.stringify(examples, null, 2));
