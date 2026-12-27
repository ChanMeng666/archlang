// Public API only. Pipe the JSON lines to read.py, or print a single plan with --source ID.
import { once } from "node:events";
import { compile, describe, toDxf } from "../dist/index.js";

let seed = 0x502d0f02;
const int = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * n);
};
const choose = (a) => a[int(a.length)];
const quote = (s) => JSON.stringify(s).replace(/[{}]/g, "\\$&");
const labels = ["", "书房", "東A", "Étage", "门^J窗", "20%%d", "A<>[]", "B\\P", "{宽}", "x\\U+0041"];
const plan = (s) => 'plan "p" { ' + s + " }";
const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) }";

const cases = {
  tie: plan(
    "wall exterior thickness 200 load_bearing { (0,0) (4000,0) } wall partition thickness 200 { (2000,0) (2000,3000) }",
  ),
  mask: plan(wall + " window on w at center width 1000"),
  curvedMask: plan(
    "wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 2500 cw } window on w at center width 1000",
  ),
  limit: plan("wall exterior thickness 200 { (0,0) arc (4000,0) radius 33554432 cw }"),
  shallow: plan("wall exterior thickness 200 { (0,0) arc (50,0) radius 30000000 cw }"),
  gap: plan("wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 30000000 cw } door on w at center width 900"),
  thickness: plan(wall + " dims auto walls"),
  zero: plan(wall + " dim (0,0)->(0,0)"),
  poche: plan("wall exterior thickness 200 material poche status new { (0,0) (3000,0) }"),
};

function sample(id) {
  const k = Math.floor(id / 6);
  const w = 5000 + int(4000);
  const h = 2500 + int(2000);
  const t = choose([100, 150, 180, 200, 220.5, 250, 300]);
  const txt = quote(choose(labels));
  const turn = () => "rotate " + int(4) * 90 + choose(["", " mirror x", " mirror y"]);
  const door = choose(["3ft", "36in", "900", "85cm", "0.95m", "912.5"]);
  const hinge = choose(["left", "right"]);
  const swing = choose(["in", "out"]);
  const category = choose(["exterior", "partition"]);
  const on = "door id=d on w at center width " + door + " hinge " + hinge + " swing " + swing;
  const straight = "wall id=w " + category + " thickness " + t + " { (0,0) (" + w + ",0) }";
  const room = "room id=r at (0,0) size " + w + "x" + h + " label " + txt;
  const dim = "dim (0,0)->(" + w + ",0) offset -500";
  const arc = (r, sense, chord = w) => "(0,0) arc (" + chord + ",0) radius " + r + " " + sense;
  switch (id % 6) {
    case 0: {
      const split = int(w - 2600) + 1300;
      const mat = choose(["brick", "poche", "concrete", "none", "tile", "insulation"]);
      const status = choose(["existing", "new", "demolish"]);
      const load = k % 2 === 0;
      const extra =
        "wall partition thickness " +
        t +
        " material " +
        mat +
        " angle " +
        int(360) +
        " status " +
        status +
        (load ? " load_bearing" : "") +
        " { (" +
        split +
        ",0) (" +
        split +
        "," +
        h +
        ") }";
      return {
        kind: "junction",
        load,
        status,
        mat,
        split,
        t,
        h,
        body: straight.replace(category, "exterior") + " " + extra + " dims auto walls",
      };
    }
    case 1: {
      const r = choose([w / 2, w / 2 + 0.001, w, w + 0.123, w + int(9000)]);
      const sense = choose(["cw", "ccw", "cw major", "ccw major"]);
      return {
        kind: "curve",
        r,
        w,
        t,
        category,
        body:
          "component u() { wall id=w " +
          category +
          " thickness " +
          t +
          " { " +
          arc(r, sense) +
          " } " +
          on +
          " dim radius w } place u() as a at (0,0) " +
          turn(),
      };
    }
    case 2: {
      const other = "window id=v on w at 20% width 800 opening id=o on w at 80% width 750";
      return {
        kind: "twins",
        category,
        w,
        body:
          "component u() { " +
          [straight, room, on, other, dim].join(" ") +
          " } place u() as a at (0,0) " +
          turn() +
          " place u() as b at (22000,0) " +
          turn(),
      };
    }
    case 3: {
      const r = choose([w / 2, w / 2 + 0.001, w * 1.234]);
      const poly = "room id=r polygon " + arc(r, "cw") + " (" + w + "," + h + ") (0," + h + ") label " + txt;
      return {
        kind: "levels",
        body:
          'level 1 "底层" { ' +
          poly +
          " " +
          dim +
          ' } level 2 "上层" { room id=r circle at (0,0) radius ' +
          h +
          ' label "圆厅" dim diameter r }',
      };
    }
    case 4: {
      const offset = choose([0, 300, -300, 12.25]);
      const x = w + choose([0, 0.005, 0.5, 0.9999]);
      const d = "dim (0,0)->(" + x + "," + h + ") offset " + offset;
      return {
        kind: "text",
        x,
        h,
        body:
          room +
          " " +
          d +
          " " +
          dim +
          " text " +
          txt +
          " dim (0,0)->(12ft6in,0) offset 750 dim (0,0)->(1.25m,0) offset 1250",
      };
    }
    case 5: {
      const r = choose([1e5, 1e6, 1e7, 3e7, 33554432]);
      const chord = k % 2 ? w : 1 + int(60) + k / 1000;
      return {
        kind: "shallow",
        r,
        chord,
        t,
        category,
        body:
          "wall id=w " + category + " thickness " + t + " { " + arc(r, "cw", chord) + " }" + (k % 2 ? " " + on : ""),
      };
    }
  }
}

function* inputs() {
  for (let id = 0; id < 2400; ++id) {
    const { body, ...meta } = sample(id);
    yield { id, ...meta, source: plan(body) };
  }
}

const [flag, key] = process.argv.slice(2);
const items =
  flag === "--cases" || Object.hasOwn(cases, key)
    ? Object.entries(cases).map(([id, source]) => ({ id, source, kind: "case" }))
    : inputs();
const seen = new Set();
for (const item of items) {
  if (key !== undefined && key !== String(item.id)) continue;
  const { source } = item;
  if (seen.has(source)) throw new Error("duplicate " + item.id);
  seen.add(source);
  if (flag === "--source") {
    console.log(source);
    break;
  }
  const result = compile(source);
  const facts = describe(source);
  const diagnostics = result.diagnostics;
  const pages = (result.pages ?? (result.scene ? [result] : [])).map(({ scene, svg, level }) => {
    const f = facts.levels?.find((v) => v.level === level) ?? facts;
    const { rooms, doors, windows, openings } = f;
    const dxf = toDxf(scene, { roomAreas: true, loadBearingLayer: item.id === "tie" || item.load });
    return { level, rooms, doors, windows, openings, svg, dxf };
  });
  if (!process.stdout.write(JSON.stringify({ ...item, diagnostics, pages }) + "\n"))
    await once(process.stdout, "drain");
}
if (!seen.size) throw new Error("unknown sample");
