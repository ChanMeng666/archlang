import { isDeepStrictEqual as equal } from "node:util";
import { compile, describe, lint } from "../dist/index.js";

const seed = 420042;
let state = seed;
function pick(n) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return Math.floor((state / 4294967296) * n);
}

function order(a, b) {
  return JSON.stringify(a).localeCompare(JSON.stringify(b), "en");
}

function normalize(d, family) {
  if (family === "open") {
    // Only an explicit "opening between" publishes centreline_at (docs/analysis.md).
    const a = d.rooms[0].bbox;
    const row = d.openings[0];
    if (row.relation) {
      if (!equal(row.centreline_at, { x: a.x + a.w, y: a.y + a.h / 2 })) throw Error("wrong opening centre");
      delete row.centreline_at;
    }
  }
  // These fields record how geometry was authored, or repeat diagnostic text.
  for (const key of ["freedom", "diagnostics", "input_graph", "instances", "derived_walls"]) delete d[key];
  for (const a of d.access.edges) {
    if (a.hostWallId === "a|b" || a.hostWallId === "b|a") a.hostWallId = "p";
  }
  for (const a of [...d.doors, ...d.windows, ...d.openings, ...d.furniture]) delete a.relation;
  if (family === "order") {
    delete d.caption;
    for (const a of [...d.doors, ...d.access.edges]) a.between.sort();
    d.rooms.sort(order);
    d.access.rooms.sort(order);
    d.circulation.rooms.sort(order);
  }
  return d;
}

function drawing(body, family, index) {
  const source = `plan "P" {\n${body}\n}`;
  const c = compile(source),
    d = describe(source),
    l = lint(source);
  if (!d.ok || !c.svg) throw Error(source + "\n" + JSON.stringify(c.diagnostics));
  // Same authored ids (and identical auto numbering) on each side.
  // For the disjoint room permutation, shuffle only floor polygons and room stamps within their own slots.
  let svg = c.svg;
  if (family === "order") {
    const lines = svg.split("\n");
    for (const test of [/^<polygon .*fill="#fbfaf7"/, /^<text /]) {
      const sorted = lines.filter((line) => test.test(line)).sort();
      for (let i = 0; i < lines.length; i++) if (test.test(lines[i])) lines[i] = sorted.shift();
    }
    svg = lines.join("\n");
  }
  if (family === "walk" || family === "curve") {
    // Compare the leaf, excluding the wall cut, in the inverse frame.
    const doors = svg.match(/<g id="A-DOOR".*?<\/g>/s)[0];
    const points = [...doors.matchAll(/<polygon points="([^"]+)" fill="(?!none)/g)];
    if (points.length !== 1) throw Error("Expected one door leaf");
    const inverse = [
      (x, y) => [x, y],
      (x, y) => [-x, y],
      (x, y) => [y, -x],
      (x, y) => [-x, -y],
      (x, y) => [x, -y],
      (x, y) => [-y, -x],
    ][index];
    const leaf = points[0][1].split(" ").map((p) => inverse(...p.split(",").map(Number)));
    if (leaf.length !== 4) throw Error("Incomplete leaf");
    const { totals, doors: entries, access, circulation } = d;
    return {
      source,
      svg: JSON.stringify(leaf),
      facts: { totals, entries, access, circulation },
      lint: l.map((x) => [x.severity, x.code]).sort(order),
      compile: c.diagnostics.map((x) => x.code).sort(),
    };
  }
  return {
    source,
    svg,
    facts: normalize(d, family),
    lint: l.map((x) => [x.severity, x.code, x.message]).sort(order),
    compile: c.diagnostics.map((x) => [x.severity, x.code]).sort(order),
  };
}

const stats = new Map(),
  sources = new Set(),
  issues = new Set();
const [filter, row, side] = process.argv.slice(2);
function compare(family, index, ...bodies) {
  if (filter && family !== filter) return;
  if (row !== undefined && Number(row) !== index) return;
  const drawings = bodies.map((b, j) => drawing(b, family, j));
  const base = drawings[0];
  if (side) {
    console.log(drawings["ABCDEF".indexOf(side)].source);
    return;
  }
  const tally = stats.get(family) ?? { groups: 0, drawings: 0, diffs: 0 };
  stats.set(family, tally);
  tally.groups++;
  tally.drawings += drawings.length;
  for (const x of drawings) sources.add(x.source);
  let differs = false;
  for (let i = 1; i < drawings.length; i++) {
    const x = drawings[i];
    for (const key of ["svg", "facts", "lint", "compile"]) {
      if (equal(x[key], base[key])) continue;
      differs = true;
      if (tally.diffs < 1 || filter) {
        let a = JSON.stringify(base[key]),
          b = JSON.stringify(x[key]),
          j = 0;
        while (j < a.length && a[j] === b[j]) j++;
        console.log(
          family,
          index,
          "ABCDEF"[i],
          key,
          a.slice(Math.max(0, j - 20), j + 85),
          "vs",
          b.slice(Math.max(0, j - 20), j + 85),
        );
      }
    }
  }
  if (differs) {
    tally.diffs++;
    issues.add(family + " " + index);
  }
}

for (let i = 0; i < 16; i++) {
  const w = 4000 + 100 * pick(15),
    h = 3000 + 100 * pick(13),
    v = 3000 + 100 * pick(10);
  const x = (pick(11) - 5) * 100,
    y = (pick(9) - 4) * 100,
    t = 800 + 100 * pick(14);
  const edge = `wall id=w exterior thickness 200 { (${x},${y}) (${x + w},${y}) }`;
  const win = `window on w at ${t} width 800`;
  const kind = ["door", "window", "opening"][i % 3];
  compare("on", i, ...[`on w at ${t}`, `at (${x + t},${y})`].map((place) => `${edge}\n${kind} ${place} width 800`));
  const a = `room id=a at (${x},${y}) size ${w}x${h}`;
  const b = `room id=b at (${x + w},${y}) size ${v}x${h}`;
  const walls = "walls from rooms exterior 200 partition 100";
  const openings = `door id=d at (${x + t},${y}) width 900\ndoor id=e at (${x + w},${y + h / 2}) width 800`;
  const pair = `${a}\n${b}`;
  const full = `${pair}\n${walls}\n${openings}`;
  compare("order", i, full, `${b}\n${a}\n${walls}\n${openings}`);
  const manual = `wall id=exterior exterior thickness 200 { (${x},${y}) (${x + w + v},${y}) (${x + w + v},${y + h}) (${x},${y + h}) close }
wall id=p partition thickness 100 { (${x + w},${y}) (${x + w},${y + h}) }`;
  compare("shell", i, full, `${pair}\n${manual}\n${openings}`);
  compare(
    "open",
    i,
    `${pair}\n${walls} { open id=o between a and b width 1500 }`,
    `${pair}\n${walls}\nopening id=o between a and b at center width 1500`,
  );
  const dir = ["right", "left", "down", "up"][i % 4],
    vertical = i % 4 >= 2;
  const sign = i % 2 === 0 ? 1 : -1,
    gap = pick(5) * 50;
  const pos = (n, c) => (vertical ? `(${x + c},${y + sign * n})` : `(${x + sign * n},${y + c})`);
  const first = sign === 1 ? 0 : w;
  const second = w + gap + (sign === 1 ? 0 : v);
  const roomA = `room id=a at ${pos(first, 0)} size ${vertical ? h + "x" + w : w + "x" + h}`;
  const size = (n) => (vertical ? n + "x" + v : v + "x" + n);
  const align = (i >> 2) % 3;
  const offset = align * 200;
  const rel = ["right-of", "left-of", "below", "above"][i % 4];
  const word = (vertical ? ["left", "center", "right"] : ["top", "middle", "bottom"])[align];
  compare(
    "relative",
    i,
    ...[`at ${pos(second, offset)}`, `${rel} a align ${word} gap ${gap}`].map(
      (z) => `${roomA}\nroom id=b ${z} size ${size(h - 400)}`,
    ),
  );
  compare(
    "strip",
    i,
    `${roomA}\nroom id=b at ${pos(second, 0)} size ${size(h)}`,
    `strip ${dir} at (${x},${y}) gap ${gap} ${vertical ? "width" : "height"} ${h} { room id=a size ${w} room id=b size ${v} }`,
  );
  compare("inline", i, `${edge}\ncomponent c(u) { window on w at u width 800 }\nc(${t})`, `${edge}\n${win}`);
  compare("let", i, `let z = ${w}\nroom at (${x},${y}) size z x ${h}`, `room at (${x},${y}) size ${w}x${h}`);
  const n = 3 + pick(2);
  const rowOf = (pos) => `window on w at ${pos} width 600`;
  const line = Array.from({ length: n }, (_, j) => rowOf(500 + 1000 * j)).join("\n");
  compare("for", i, `${edge}\nfor j in 0..${n} { ${rowOf("500 + j * 1000")} }`, `${edge}\n${line}`);
  compare(
    "repeated-calls",
    i,
    `${edge}\ncomponent c(z) { ${rowOf("z")} }\n` +
      Array.from({ length: n }, (_, j) => `c(${500 + 1000 * j})`).join("\n"),
    `${edge}\n${line}`,
  );
  compare(
    "units",
    i,
    ...[
      ["mm", 1],
      ["cm", 10],
      ["m", 1000],
    ].map(([suffix, k]) => {
      const u = (n) => n / k + suffix;
      return `room at (${u(x)},${u(y)}) size ${u(w + 3)}x${u(h + 7)}\nwalls from rooms exterior ${u(200)} partition ${u(100)}\nwindow on exterior at ${u(t)} width ${u(800)}`;
    }),
  );
  compare(
    "default",
    i,
    `${edge}\ndoor on w at ${t} width 900`,
    `units mm\ngrid 0\n${edge}\ndoor hinged on w at ${t} width 900 hinge left swing in`,
  );
  // Use the same namespace on both sides. Transform the second input by hand.
  const corner = (X, Y) => `(${X},${Y})`;
  const unit = (op) => {
    const move = (u, v) =>
      op === "turn" ? [-v, u] : op === "mirror" ? [-u, v] : op === "move" ? [u + x + 3000, v + y - 8000] : [u, v];
    const point = (u, v) => corner(...move(u, v));
    const box = (u, v, dx, dy) => {
      const [l, p] = move(u, v),
        [r, q] = move(u + dx, v + dy);
      return `at ${corner(Math.min(l, r), Math.min(p, q))} size ${Math.abs(r - l)}x${Math.abs(q - p)}`;
    };
    return `room id=r ${box(0, 0, w, h)} label "R"
wall id=w exterior thickness 200 { ${point(0, 0)} ${point(w, 0)} ${point(w, h)} ${point(0, h)} close }
door id=d at ${point(t, 0)} width 900 swing ${op === "mirror" ? "out" : "in"}
furniture id=f sofa_l ${box(1200, h - 1400, 2000, 1100)}${op === "mirror" ? " mirror" : op === "turn" ? " rotate 90" : ""} in r`;
  };
  const put = (body, frame) => `component c(){\n${body}\n}\nplace c() as k at ${frame}`;
  for (const [op, frame] of [
    ["move", corner(x + 3000, y - 8000)],
    ["turn", "(0,0) rotate 90"],
    ["mirror", "(0,0) mirror x"],
  ]) {
    compare(op, i, put(unit("base"), frame), put(unit(op), "(0,0)"));
  }
}
const frames = ["", "mirror x", "rotate 90", "rotate 180", "mirror y", "rotate 90 mirror x"];
const placed = (p, t) => `component c(){\n${p}\n}\nplace c() as k at (0,0) ${t}`;
const walkSeed = 4239;
let sw = walkSeed;
const next = (n) => {
  sw = (Math.imul(sw, 1664525) + 1013904223) >>> 0;
  return sw % n;
};
for (let i = 0; i < 140; i++) {
  const w = (25 + next(24)) * 100,
    h = (26 + next(20)) * 100,
    s1 = (7 + next(6)) * 100,
    s2 = (6 + next(14)) * 100;
  const x = (next((w - s1) / 50) + 1) * 50,
    y = (next((h - s2) / 50) + 1) * 50,
    d = (6 + next(w / 100 - 12)) * 100;
  const p = `room id=a at (0,0) size ${w}x${h}
walls from rooms exterior 200 partition 100
door on exterior at ${d} width 900
furniture id=f bed at (${x},${y}) size ${s1}x${s2} in a`;
  compare("walk", i, ...frames.map((t) => placed(p, t)));
}
for (let i = 0; i < 64; i++) {
  const r = 1500 + (i % 8) * 100,
    d = 100 * (Math.floor(i / 8) + 5);
  const ring = `(${-r},0) arc (${r},0) radius ${r} cw arc (${-r},0) radius ${r} cw`;
  const p = `room id=r ${i % 2 === 0 ? "circle at (0,0) radius " + r : "polygon " + ring}
wall id=w exterior thickness 200 { ${ring} close }
door id=d on w at ${d} width 800`;
  compare("curve", i, ...frames.map((t) => placed(p, t)));
}
if (!side) {
  if (stats.size === 0) throw Error("Unknown group or row");
  console.log({
    seed,
    walkSeed,
    groups: [...stats.values()].reduce((n, s) => n + s.groups, 0),
    runs: [...stats.values()].reduce((n, s) => n + s.drawings, 0),
    unique: sources.size,
    differences: issues.size,
  });
  console.table(Object.fromEntries(stats));
  if (issues.size) process.exitCode = 1;
}
