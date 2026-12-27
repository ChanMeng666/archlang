// Run from the repo root after both builds. Optional argument prints one source.
import { describe, toScene } from "@chanmeng666/archlang";
import { adaptPlan, buildMesh, validateScene3D } from "@chanmeng666/archlang-3d";
import { makeNodeWorld, writeGlb } from "@chanmeng666/archlang-3d/node";
import { bounds, decode, get, inspect, metric } from "./geometry.mjs";
import assert from "node:assert/strict";

const world = makeNodeWorld(".");
let state = 0x9c0de;
function rand(lo, hi) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return lo + Math.floor((state / 2 ** 32) * (hi - lo + 1));
}
const ring = "(0,0) (6000,0) (6000,5000) (0,5000)";
const house = "wall id=w exterior thickness 200 { " + ring + " close }";
const room = 'room id=r at (0,0) size 6000x5000 label ""';
const plan = (i, body) => `plan "庭院 ${i}" {
${body}
}`;

// The functions below carry expectations from the source parameters, never
// from Scene3D. Check both the raw mesh and separately decoded GLB bytes.

// In a GLB a stair is one primitive. Recover each board's top independently
// from horizontal triangles with positive Y winding, grouped by height.
function treadTops(boards) {
  const byHeight = new Map();
  for (const { positions: p, indices: ix } of boards) {
    for (let i = 0; i < ix.length; i += 3) {
      const a = 3 * ix[i],
        b = 3 * ix[i + 1],
        c = 3 * ix[i + 2],
        h = p[a + 1];
      if (h !== p[b + 1] || h !== p[c + 1]) continue;
      if ((p[b + 2] - p[a + 2]) * (p[c] - p[a]) <= (p[b] - p[a]) * (p[c + 2] - p[a + 2])) continue;
      if (!byHeight.has(h)) byHeight.set(h, []);
      for (const v of [a, b, c]) byHeight.get(h).push(p[v], h, p[v + 2]);
    }
  }
  return [...byHeight].sort(([a], [b]) => a - b).map(([, positions]) => ({ positions }));
}

function openings(i) {
  const t = rand(100, 300),
    h = rand(2600, 3400),
    dw = rand(700, 1100),
    ow = rand(800, 1400);
  const ww = rand(500, 1300),
    sill = rand(600, 1000),
    wh = [20, 39, 40, 80, 81, 1100, 1200, 1300][i % 8];
  const at = i % 3 ? 4900 : 6000 - ww / 2;
  return {
    source: plan(
      i,
      `height ${h}
wall id=w exterior thickness ${t} { (0,0) (6000,0) }
door id=d on w at 1000 width ${dw} swing in
opening id=o on w at 2800 width ${ow} head 2400
window id=x on w at ${at} width ${ww} sill ${sill} head ${sill + wh}`,
    ),
    test({ d, near, vol, span }) {
      near("describe door", d.doors[0]?.width, dw);
      near("describe opening", d.openings[0]?.head, 2400);
      near("describe window", d.windows[0]?.head, sill + wh);
      vol("L1/wall:w", t * (6000 * h - dw * 2100 - ow * 2400 - ww * wh));
      span("L1/door:d", 0, 1000 - dw / 2, 1000 + dw / 2);
      span("L1/door:d", 1, 0, 2100);
      for (const part of ["frame", "glass"]) {
        span("L1/window:x:" + part, 0, at - ww / 2, at + ww / 2);
        span("L1/window:x:" + part, 1, sill, sill + wh);
      }
    },
  };
}

function stairs(i) {
  const h = rand(2400, 3600),
    run = rand(2200, 3900),
    width = rand(600, 1100);
  const depth = [120, 200, 310.125, h - 1, h, h + 1][i % 6];
  const gap = i % 2 === 0,
    rise = h + (gap ? 2500 : 0);
  const floor = `${house}
${room}`;
  const step = `stair id=s at (500,500) size ${width}x${run} dir`;
  const hole = `void at (500,500) size ${width}x${run}`;
  return {
    source: plan(
      i,
      `level -1 "地下" height ${h} {
${floor}
${step} up rail none
}
${
  gap
    ? `level 0 height 2500 {
${floor}
${hole}
}`
    : ""
}
level 1 "楼上" slab ${depth} {
${floor}
${hole}
${step} down
}`,
    ),
    test({ d, near, vol, span, nodes, flag }) {
      const st = d.levels[0].stairs[0],
        top = d.levels.at(-1).heights;
      near("describe rise", top.elevation, rise);
      near("describe slab", top.slab, depth);
      const thick = Math.min(depth, gap ? 2500 : h);
      span("L1/slab:slab", 1, rise - thick, rise);
      vol("L1/slab:slab", (6200 * 5200 - width * run) * thick);
      vol("L1/floor:r", (6000 * 5000 - width * run) * 5, 0.00015);
      if (nodes.filter((n) => /^L-?\d+\/stair:s$/.test(n.key)).length !== 1) flag("stair count");
      const boards = treadTops(get(nodes, "L-1/stair:s"));
      near("tread count", boards.length, st.treads);
      near("riser", st.riser_mm, rise / st.risers, 0.006);
      boards
        .map((b) => bounds([b])[1][1])
        .sort((a, b) => a - b)
        .forEach((y, k) => {
          near("tread Y", y, 5 + (rise * (k + 1)) / st.risers);
        });
      span("L-1/stair:s:stringer", 0, 500, 500 + width);
      span("L-1/stair:s:stringer", 2, 500, 500 + run);
    },
  };
}

function twins(i) {
  const h = rand(2400, 3500),
    run = rand(2100, 3900),
    angle = 90 * (i % 4);
  const mirror = i % 8 < 4 ? "x" : "y";
  const copies = [
    ["a", 0, 0, ""],
    ["b", 15000, angle, mirror],
  ];
  const calls = copies.map(
    ([id, x, r, m]) => `place unit() as ${id} at (${x},0) rotate ${r}${m ? " mirror " + m : ""}`,
  );
  return {
    source: plan(
      i,
      `height ${h}
component unit() {
${house}
${room}
window id=x on w at 1600 width 1000
stair id=s at (500,500) size 900x${run} dir up rail none
void at (3000,1000) size 1000x1800
}
${calls.join("\n")}`,
    ),
    test({ d, near, span, nodes, vol, flag }) {
      vol("L1/slab:slab", 2 * (6200 * 5200 - 1000 * 1800) * 200);
      for (const [id, dx, r, m] of copies) {
        function point(x, z) {
          if (m === "x") x = -x;
          if (m === "y") z = -z;
          for (let a = 0; a < r; a += 90) [x, z] = [-z, x];
          return [x + dx, z];
        }
        const key = "L1/stair:" + id + ".s";
        const st = d.stairs.find((t) => t.id === id + ".s");
        const boards = treadTops(get(nodes, key));
        near("treads", boards.length, st.treads);
        const low = bounds([boards[0]]),
          high = bounds([boards.at(-1)]);
        near("low step", low[1][1], 5 + h / st.risers);
        near("high step", high[1][1], 5 + h - h / st.risers);
        const foot = point(950, 500 + run),
          head = point(950, 500);
        for (const [j, k] of [
          [0, 0],
          [1, 2],
        ]) {
          if (foot[j] !== head[j] && (foot[j] - head[j]) * (low[k][0] - high[k][0]) <= 0) flag("ascent");
          const a = point(1100, -8)[j],
            b = point(2100, 8)[j];
          span("L1/window:" + id + ".x:glass", k, Math.min(a, b), Math.max(a, b));
        }
        vol("L1/floor:" + id + ".r", (6000 * 5000 - 1000 * 1800) * 5);
      }
    },
  };
}

// A four-hip parallelogram rotated by an arbitrary angle, with the four
// vertices rounded to whole mm. The host wall is well inside its projection.
function hips(i) {
  const rot = (rand(0, 35999) * Math.PI) / 18000;
  const x = Math.round(Math.cos(rot) * 12000),
    z = Math.round(Math.sin(rot) * 12000);
  const u = Math.round(-Math.sin(rot) * 8000),
    v = Math.round(Math.cos(rot) * 8000);
  const p = (a, b) => "(" + Math.round(a * x + b * u) + "," + Math.round(a * z + b * v) + ")";
  const pitch = rand(5, 68),
    width = rand(450, 1200),
    length = rand(650, 1800);
  return {
    source: plan(
      i,
      `height 2800
wall exterior thickness 200 { ${p(0.25, 0.45)} ${p(0.75, 0.45)} }
roof polygon ${p(0, 0)} ${p(1, 0)} ${p(1, 1)} ${p(0, 1)} edges eave eave eave eave pitch ${pitch} eaves 2800
roof_window id=b at ${p(0.5, 0.2)} width ${width} length ${length}`,
    ),
    test({ group, near, d }) {
      near("describe width", d.roof_windows[0].width, width);
      const hole = width * length * Math.cos((pitch * Math.PI) / 180);
      group("hip cut", (k) => k.startsWith("L1/roof:roof_1:"), 150 * (x * v - z * u - hole), 0.00002);
    },
  };
}

function roofs(i) {
  const pitch = [1, 15, 30, 45, 60, 75, 85, rand(5, 65)][i % 8],
    theta = (pitch * Math.PI) / 180;
  const e = rand(2100, 3100),
    width = rand(300, 1500),
    length = rand(300, 1700);
  const x = [width / 2, width / 2 + 25, width / 2 + 10, 3000, 3000][i % 5],
    z = rand(1250, 3650);
  const depth = length * Math.cos(theta);
  return {
    source: plan(
      i,
      `height 3000
wall exterior thickness 200 { (0,0) (6000,0) }
roof polygon ${ring} rise up pitch ${pitch} eaves ${e}
roof_window id=b at (${x},${z}) width ${width} length ${length}`,
    ),
    test({ d, near, span, group }) {
      const light = d.roof_windows[0];
      near("describe width", light.width, width);
      near("describe length", light.length, length);
      const mid = e + (5000 - z) * Math.tan(theta);
      near("describe head", light.head, mid + (length * Math.sin(theta)) / 2, 0.01);
      span("L1/roof:b:frame", 0, x - width / 2, x + width / 2);
      span("L1/roof:b:frame", 2, z - depth / 2, z + depth / 2);
      span(
        "L1/roof:b:frame",
        1,
        mid - (length * Math.sin(theta)) / 2 - 150,
        mid + (length * Math.sin(theta)) / 2,
        0.02,
      );
      span("L1/roof:b:glass", 0, x - width / 2 + 40, x + width / 2 - 40);
      group("roof cut", (k) => k.startsWith("L1/roof:roof_1:"), 150 * (6000 * 5000 - width * depth), 0.00002);
    },
  };
}

function wells(i) {
  const x = rand(150, 500),
    w = rand(500, 1400);
  const [z, h, cut] = [
    [-100, 1000, 1000],
    [-99, 1000, 1000],
    [3100, 1000, 1000],
    [-1100, 1000, 0],
    [-500, 5000, 4200],
    [1050, 850, 850],
  ][i % 6];
  return {
    source: plan(
      i,
      `wall exterior thickness 200 { (0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000) close }
void id=v at (${x},${z}) size ${w}x${h}`,
    ),
    test({ d, near, vol, rows, flag }) {
      near("describe void", d.voids[0].size.w, w);
      const missed = rows.some((t) => t.rule === "void-not-cut-non-rect" && t.value === "slab");
      if (!cut && missed) flag("outside void flagged");
      if (missed && cut) return; // the documented fallback
      vol("L1/slab:slab", (4200 * 4200 - 2000 * 2000 - w * cut) * 200);
    },
  };
}

function precision(i) {
  const x = [0, 100000, 1250000, 17000000, 33000000][i % 5];
  const gap = [0.125, 0.5, 1, 3][Math.floor(i / 5) % 4],
    length = rand(3000, 8000);
  return {
    source: plan(
      i,
      `height 2800
wall id=w exterior thickness 100 { (${x},0) (${x + length},0) }
window on w at ${500 + gap} width 1000`,
    ),
    test({ d, near, vol, span }) {
      near("describe window", d.windows[0].width, 1000);
      vol("L1/wall:w", (length * 2800 - 1000 * 1200) * 100, 0.001);
      span("L1/window:window_1:glass", 0, x + gap, x + gap + 1000, 2);
    },
  };
}

// The second flight starts at the landing's east edge. A winder adds n-1
// risers to the quarter turn. The last flight steps onto the next floor.
function turns(i) {
  const n = (i % 8) + 1,
    r1 = i === 0 ? 1101 : rand(2, 14),
    r2 = rand(2, 14);
  const h = rand(2300, 3800),
    length = i === 0 ? 16500 : rand(1150, 2850);
  const riseCount = r1 + r2 + n - 1;
  return {
    source: plan(
      i,
      `height ${h}
wall exterior thickness 100 { (0,0) (5000,0) }
stair id=s dir up width 1000${i % 3 ? "" : " rail none"} {
  flight at (0,1500) size 1000x${length} risers ${r1}
  landing at (0,500) size 1000x1000${n > 1 ? " winders " + n : ""}
  flight at (1000,500) size 1500x1000 risers ${r2}
}`,
    ),
    test({ nodes, d, span, near }) {
      const steps = treadTops(get(nodes, "L1/stair:s"));
      near("describe risers", d.stairs[0].risers, riseCount);
      near("landing", d.stairs[0].landings[0].level_mm, (h * r1) / riseCount);
      near("step count", steps.length, riseCount - 1);
      steps.forEach((s, k) => {
        near("tread height", bounds([s])[1][1], 5 + (h * (k + 1)) / riseCount);
      });
      span("L1/stair:s", 0, 0, 2500);
      span("L1/stair:s", 2, 500, 1500 + length);
    },
  };
}

// Use stroked panel quadrilaterals from the core's drawing. Their depth
// is symbolic, so use only their union's two extremes along the wall.
function sliding(i) {
  const kind = ["sliding", "glazed_sliding", "barn", "pocket"][i % 4];
  const open = [0, 0.5, 1, rand(1, 999) / 1000][Math.floor(i / 4) % 4];
  const side = ["barn", "pocket"].includes(kind) && i % 3 === 0 ? "both" : i % 3 === 1 ? "left" : "right";
  const width = rand(900, 2400),
    t = rand(75, 320);
  return {
    doors: "plan",
    source: plan(
      i,
      `component f() {
wall id=w exterior thickness ${t} { (0,0) (8000,0) }
door id=d ${kind} on w at 4000 width ${width}${kind === "barn" ? " swing in" : ""} slide ${side} open ${open}
}
place f() as a at (0,0)
place f() as b at (15000,0) rotate 90 mirror ${i % 2 ? "x" : "y"}`,
    ),
    test({ drawing, span, near }) {
      const panels = drawing.nodes
        .filter((n) => n.layer === "doors" && n.prim.t === "polygon" && n.prim.pts.length === 4 && n.paint.stroke)
        .map((n) => n.prim.pts);
      for (const [copy, axis] of [
        ["a", 0],
        ["b", 2],
      ]) {
        const points = panels.filter((p) => p[0].x < 10000 === (copy === "a")).flat();
        near("drawn corners", points.length, side === "both" || kind.endsWith("sliding") ? 8 : 4);
        const along = points.map((p) => (axis === 0 ? p.x : p.y));
        span(
          "L1/door:" + copy + ".d" + (kind === "glazed_sliding" ? ":frame" : ""),
          axis,
          Math.min(...along),
          Math.max(...along),
        );
      }
    },
  };
}

function corners(i) {
  const overlap = [-1, 0, 1, 9, 10, 10.001, 11, 100][i % 8],
    x = rand(700, 1500),
    z = rand(600, 1400);
  const point = (a, b) => "(" + a.toFixed(3) + "," + b.toFixed(3) + ")";
  return {
    source: plan(
      i,
      `wall exterior thickness 200 { (1000,3000) (3000,3000) }
roof polygon (0,0) (4000,0) (4000,4000) (0,4000) rise up pitch 60 eaves 2800
roof_window id=a at ${point(x, z)} width 1000 length 1600
roof_window id=b at ${point(x + 1000 - overlap, z + 800 - overlap)} width 1000 length 1600`,
    ),
    test({ near, group, nodes }) {
      const want = overlap > 0 ? 1 : 2;
      near("glazing count", nodes.filter((n) => n.key.endsWith(":glass")).length, want);
      group("cut volume", (k) => k.startsWith("L1/roof:roof_1:"), 150 * (4000 * 4000 - 800000 * want));
    },
  };
}

// Convex rooms with one nearly straight turn. Twice its cap triangle's
// signed area in plan is the small integer "hump", in square mm.
function caps(i) {
  const y = [0, 2000, 8000, 16000, 32000][i % 5];
  const w = rand(1500, 6500),
    hump = rand(1, 4),
    z = y + 4000;
  const source = plan(
    i,
    `wall exterior thickness 100 { (0,-500) (4000,-500) }
room polygon (${2 * w - 1},${y + 2 * hump}) (0,${z}) (0,${y}) (${w},${y + hump})`,
  );
  return {
    source,
    test({ vol }) {
      const area = ((2 * w - 1) * 4000 + hump) / 2;
      vol("L1/floor:room_1", area * 5, 0.00001);
      vol("L1/slab:slab", (area + 4000 * 100) * 200, 0.00001);
    },
  };
}

// Two corners overlap by exactly 10 x 10 mm, or differ by a micrometre.
// A warning from the core about room overlap is independent of the 3D rule.
function overlap(i) {
  const w = rand(1000, 4500),
    h = rand(1000, 4500);
  const offset = [0, -1, 0, 1][i % 4];
  const lift = offset < 0 ? 0.5 : 0;
  return {
    source: plan(
      i,
      `wall exterior thickness 100 { (0,0) (4000,0) }
room id=a at (0,0) size ${w}x${h}
room id=b at (${(w - 10 + offset / 1000).toFixed(3)},${h - 10}) size 3000x2000`,
    ),
    test({ span, warnings, flag }) {
      if (warnings.some((w) => w.code === "W3D_FLOOR_OVERLAP") !== lift > 0) flag("overlap warning");
      span("L1/floor:b", 1, lift, lift + 5);
    },
  };
}

// Paired plans follow README lines 192-195. Extend a partial roof
// exactly to the room boundary and check the recorded uncovered area.
function partial(i) {
  const x = 3000 + Math.floor(i / 2) * 10;
  const right = i % 2 ? 6000 : x;
  const pitch = 10 + (Math.floor(i / 2) % 40);
  const eaves = 2700 + Math.floor(i / 2);
  return {
    source: plan(
      i,
      `${house}
${room}
roof polygon (-100,-100) (${right},-100) (${right},5100) (-100,5100) rise up pitch ${pitch} eaves ${eaves}`,
    ),
    test({ rows, near, group }) {
      const rowsOpen = rows.filter((r) => r.rule === "roof-room-part-open" && r.id === "r");
      near("partial warning", rowsOpen.length, i % 2 ? 0 : 1);
      near("uncovered area", rowsOpen[0]?.value.mm2 ?? 0, (6000 - right) * 5000);
      group("roof volume", (k) => k.startsWith("L1/roof:roof_1:"), 150 * (right + 100) * 5200, 0.00002);
    },
  };
}

const totals = { inputs: 0, distinct: 0, accepted: 0, glbs: 0, shells: 0, primitives: 0, triangles: 0, exceptions: 0 };
const sources = new Set(),
  issues = new Map();
const families = {
  openings,
  stairs,
  twins,
  roofs,
  wells,
  precision,
  hips,
  turns,
  sliding,
  corners,
  caps,
  overlap,
  partial,
};
for (const [name, make] of Object.entries(families)) {
  for (let i = 0; i < 400; i++) {
    let item = make(i);
    const body = (s) => s.slice(s.indexOf("\n"));
    for (let retry = 0; sources.has(body(item.source)); retry++) {
      assert(retry < 20);
      item = make(i);
    }
    const { source, test, doors } = item;
    sources.add(body(source));
    const id = name + "-" + i;
    if (process.argv[2]) {
      if (process.argv[2] === id) {
        console.log(source);
        process.exit(0);
      }
      continue;
    }
    totals.inputs++;
    const flagged = new Set();
    function report(label, detail = "") {
      const key = name + " " + label;
      if (flagged.has(key)) return;
      flagged.add(key);
      if (!issues.has(key)) issues.set(key, { count: 0, id, detail });
      issues.get(key).count++;
    }
    try {
      const d = describe(source, { facts: ["stairs"] }),
        r = adaptPlan(source, { world });
      if (!r.ok || !d.ok) {
        report(
          "refused",
          d.diagnostics.map((x) => x.code),
        );
        continue;
      }
      totals.accepted++;
      const problems = validateScene3D(r.scene);
      if (problems.length) report("invalid scene", problems[0]);
      const mesh = buildMesh(r.scene, { doors });
      const drawing = doors ? toScene(r.storeys[0].ir) : undefined;
      const file = decode(await writeGlb(mesh));
      totals.glbs++;
      for (const [path, nodes] of [
        ["mesh", metric(mesh)],
        ["glb", file],
      ]) {
        const flag = (label, detail) => report(path + " " + label, detail);
        const byKey = new Map();
        for (const n of nodes) {
          let total = 0;
          for (const shell of n.shells) {
            const t = inspect(shell);
            totals[path === "mesh" ? "shells" : "primitives"]++;
            if (path === "glb") totals.triangles += shell.indices.length / 3;
            for (const property of ["zero", "opposed", "unmatched", "reused"]) if (t[property]) flag(property, n.key);
            if (!(t.volume > 0)) flag("volume sign", n.key);
            total += t.volume;
          }
          if (byKey.has(n.key)) flag("duplicate", n.key);
          byKey.set(n.key, total);
        }
        function near(label, a, b, tol = 0.003) {
          if (!(Math.abs(a - b) <= tol)) flag(label, [a, b]);
        }
        function span(key, j, a, b, tol) {
          const ends = bounds(get(nodes, key))[j];
          near(key + " axis " + j, ends[0], a, tol);
          near(key + " axis " + j, ends[1], b, tol);
        }
        function group(label, match, expected, rel = 0.000005) {
          let total = 0;
          for (const [k, v] of byKey) if (match(k)) total += v;
          near(label, total, expected, rel * expected);
        }
        const vol = (k, v, rel) => group(k + " volume", (key) => key === k, v, rel);
        test({ d, near, vol, span, flag, group, nodes, rows: mesh.assumptions, drawing, warnings: r.warnings });
      }
    } catch (e) {
      totals.exceptions++;
      report("exception", String(e.stack).split("\n").slice(0, 3));
    }
  }
}
assert(!process.argv[2], "Unknown case");
totals.distinct = sources.size;
console.log(JSON.stringify(totals));
for (const [label, info] of issues) console.log(label, JSON.stringify(info));
