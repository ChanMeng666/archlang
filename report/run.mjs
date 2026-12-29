import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// Read the built public entry directly, keeping this standalone audit out of the package consumer inventory.
import { describe } from "../dist/index.js";
import { adaptPlan, buildMesh, drawView } from "../packages/archlang-3d/src/index.ts";
import { bounds, hits, inspect, measure, round, span, vertices, vertical, volume } from "./mesh.mjs";

// Calibrate polarity, orientation consistency and the zero-area check on a 1 mm tetrahedron.
// These are local arrays only, never plans and never included in corpus totals.
function calibrate() {
  const positions = [0, 0, 0, 1000, 0, 0, 0, 1000, 0, 0, 0, 1000];
  const indices = [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3];
  const good = inspect({ positions, indices });
  assert.deepEqual(good, { triangles: 4, flat: 0, badEdges: 0, nonpositive: 0, volume: 1 / 6 });
  assert.equal(inspect({ positions, indices: [...indices].reverse() }).nonpositive, 1);
  assert.equal(inspect({ positions, indices: [0, 1, 2, ...indices.slice(3)] }).badEdges, 3);
  assert.equal(inspect({ positions, indices: [0, 1, 1] }).flat, 1);
}
calibrate();

const read = (name) => readFileSync(new URL(name + ".arch", import.meta.url), "utf8");
const seed = 39;
let state = seed;
function pick(n) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state % n;
}
const totals = { seed, plans: 0, affected: 0, shells: 0, triangles: 0, flat: 0, badEdges: 0, nonpositive: 0 };
const cases = [];
function test(name, src, check) {
  cases.push({ name, src, check });
}
function run({ name, src, check }) {
  const d = describe(src),
    r = adaptPlan(src);
  assert(d.ok, name);
  if (!r.ok) throw Error(name + " " + r.refusal.message);
  const mesh = buildMesh(r.scene),
    nodes = mesh.nodes;
  const node = (kind, id, part, level) => {
    const n = nodes.find(
      (n) => n.kind === kind && (!id || n.id === id) && n.part === part && (level == null || n.level === level),
    );
    assert(n, [name, kind, id, part, level].join(" "));
    return n;
  };
  const issues = new Set();
  const flag = (id, failed) => {
    if (failed) issues.add(id);
  };
  const say = (...args) => console.log(name, ...args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))));
  for (const n of nodes)
    n.shells.forEach((s, i) => {
      const m = measure(s);
      totals.shells++;
      for (const k of ["triangles", "flat", "badEdges", "nonpositive"]) totals[k] += m[k];
      if (m.flat || m.badEdges || m.nonpositive) say("inspect", n.key, i, m);
    });
  const section = () => {
    const v = drawView(src, { kind: "section" });
    if (!v.ok) throw Error(name + " " + v.refusal.message);
    return v.svg;
  };
  check({ d, r, mesh, nodes, node, flag, say, section });
  if (issues.size) {
    totals.affected++;
    say("confirmed", [...issues]);
  }
  totals.plans++;
}
for (const curved of [true, false]) {
  const src = curved ? read("arc") : read("arc").replace("arc (4000,0) radius 2000 cw", "(4000,0)");
  test(curved ? "arc" : "straight", src, ({ d, node, flag, say, section }) => {
    const f = node("window", "a", "frame");
    const shellPoints = f.shells.flatMap(vertices);
    const range = span(shellPoints.map(([x, , z]) => (curved ? Math.hypot(x / 1000 - 2000, z / 1000) : z / 1000))).map(
      round,
    );
    say("width", d.windows[0].width, curved ? "radius" : "depth", range, "frame Y", bounds(f)[1]);
    say(
      "frame at x=2000 Y=925",
      hits(f, 2, 2000, 925),
      "section",
      section().match(/class="cut-secondary" d="([^"]+)/)?.[1],
    );
    const centre = curved ? 2000 : 0;
    flag("W1", range[0] < centre - 22.002 || range[1] > centre + 22.002);
  });
}

const poche = (svg) =>
  svg
    .match(/class="poche" d="([^"]+)/)?.[1]
    .split("Z")
    .filter(Boolean);
for (const order of ["ab", "ba", "a", "b"]) {
  const src = read("wells").replace(/( {2}void id=a.*\n)( {2}void id=b.*\n)/, (_, a, b) =>
    [...order].map((k) => (k === "a" ? a : b)).join(""),
  );
  test("wells-" + order, src, ({ node, d, mesh, flag, say, section }) => {
    const slab = node("slab"),
      finish = node("floor");
    const expected = (24540000 - (order.includes("a") ? 5000000 : 0) - (order.includes("b") ? 1440000 : 0)) * 200;
    say(
      "voids",
      d.voids.map((v) => v.id),
      "slab",
      volume(slab),
      "finish",
      volume(finish),
      "A",
      vertical(slab, 2500, 1000),
      "B",
      vertical(slab, 2500, 2600),
    );
    say(
      "missed",
      mesh.assumptions.filter((a) => a.rule === "void-not-cut-non-rect").map((a) => a.id + "/" + a.value),
      "section",
      poche(section()).slice(0, 2),
    );
    flag("S1", volume(slab) !== expected || volume(finish) !== (expected / 200 - 2040000) * 5);
  });
}
for (const head of [2800, 2801]) {
  test(
    "head-" + head,
    read("clerestory").replace("2801", String(head)),
    ({ node, nodes, d, mesh, section, say, flag }) => {
      const w = node("wall", "w", undefined, 0);
      const glass = nodes.find((n) => n.part === "glass");
      say(
        "head",
        d.levels[0].windows[0].head,
        "wall",
        vertical(w, 1500, 0),
        "glass",
        glass ? bounds(glass)[1] : "absent",
        mesh.assumptions.filter((a) => a.id === "a" && a.rule !== "window-inside-probe").map((a) => [a.rule, a.value]),
      );
      say("section", poche(section()).slice(1, 3));
      flag("W2", !glass || bounds(glass)[1][1] !== 2800);
    },
  );
}

for (const [name, sides, x, y] of [
  ["corner", ["top", "right"], 6001, -1],
  ["corner-sw", ["bottom", "left"], 1, 4001],
  ["corner-nw", ["top", "left"], 1, -1],
  ["corner-se", ["bottom", "right"], 6001, 4001],
]) {
  const src = read("corner")
    .replaceAll("r.top", "r." + sides[0])
    .replaceAll("r.right", "r." + sides[1])
    .replaceAll("6001", String(x));
  test(name, src, ({ node, d, section, say, flag }) => {
    const w = node("wall"),
      a = node("window", "a", "glass"),
      b = node("window", "b", "glass");
    say(
      "pair",
      d.windows.map((o) => o.corner_with),
      "wall",
      vertical(w, x, y),
      "volume",
      volume(w),
      "panes",
      vertical(a, x, y),
      vertical(b, x, y),
    );
    say("section", poche(section()).slice(1, 3));
    flag("W3", volume(w) !== 11402000000);
  });
}

const plan = (body) => 'plan "Test" {\n  ' + body + "\n}\n";
const base = "wall id=w exterior thickness 200 { (0,0) (6000,0) }";
for (const [name, x, y, start, end, area] of [
  ["tee", 3000, 0, 100, 3000, 1200000],
  ["cross", 3000, -3000, 100, 3000, 1200000],
  ["elbow", 6000, 0, 100, 3000, 1210000],
  ["butt", 3000, 100, 100, 3000, 1200000],
]) {
  test(
    name,
    plan(base + "\n  wall id=p partition thickness 100 { (" + x + "," + y + ") (" + x + ",3000) }"),
    ({ node, say }) => {
      const a = node("wall", "w"),
        b = node("wall", "p");
      const seam = (n) => hits(n, 2, x - 13, 1100);
      say("seam", seam(a), seam(b), "volumes", volume(a), volume(b));
      assert.deepEqual(seam(a), [[-100, start]]);
      assert.deepEqual(
        seam(b)
          .flat()
          .sort((a, b) => a - b),
        y < 0 ? [y, -100, start, end] : [start, end],
      );
      assert.equal(volume(a), area * 3000);
      assert.equal(volume(b), 100 * (end - start) * (y < 0 ? 2 : 1) * 3000);
    },
  );
}

const ring = "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
const room = "room id=r at (0,0) size 6000x4000";
const sectionAt = (x) => "section A (" + x + ",-500)->(" + x + ",4500) look east";
function near(got, expected, tol = 0.003) {
  assert(Math.abs(got - expected) <= tol, JSON.stringify({ got, expected, tol }));
}

// Orthogonal probes measure the actual cut in masonry, independent of the leaf or glazing.
for (let i = 0; i < 24; i++) {
  const t = 90 + pick(191),
    h = 2500 + pick(1001),
    dx = 700 + pick(501),
    wx = 3600 + pick(1001);
  const dw = 700 + pick(401),
    ww = 800 + pick(901),
    dh = 1900 + pick(401),
    s = 500 + pick(601),
    wh = 1700 + pick(601);
  const src = plan(
    [
      "height " + h,
      base.replace("200", String(t)),
      "door id=d on w at " + dx + " width " + dw + " head " + dh,
      "window id=a on w at " + wx + " width " + ww + " sill " + s + " head " + wh,
      sectionAt(i % 2 ? wx : dx),
    ].join("\n  "),
  );
  test("cuts-" + i, src, ({ node, d, section, say }) => {
    const wall = node("wall");
    assert.deepEqual(
      [
        d.heights.walls[0].height,
        d.doors[0].width,
        d.doors[0].head,
        d.windows[0].width,
        d.windows[0].sill,
        d.windows[0].head,
      ],
      [h, dw, dh, ww, s, wh],
    );
    assert.deepEqual(bounds(wall), [
      [0, 6000],
      [0, h],
      [-t / 2, t / 2],
    ]);
    assert.deepEqual(
      hits(wall, 0, 1300, 1).sort((a, b) => a[0] - b[0]),
      [
        [0, dx - dw / 2],
        [dx + dw / 2, wx - ww / 2],
        [wx + ww / 2, 6000],
      ].sort((a, b) => a[0] - b[0]),
    );
    assert.deepEqual(vertical(wall, dx, 1), [[dh, h]]);
    assert.deepEqual(
      vertical(wall, wx, 1).sort((a, b) => a[0] - b[0]),
      [
        [0, s],
        [wh, h],
      ],
    );
    near(volume(wall), t * (6000 * h - dw * dh - ww * (wh - s)));
    assert.deepEqual(bounds(node("door")), [
      [dx - dw / 2, dx + dw / 2],
      [0, dh],
      [-20, 20],
    ]);
    assert.deepEqual(bounds(node("window", "a", "glass")), [
      [wx - ww / 2, wx + ww / 2],
      [s, wh],
      [-8, 8],
    ]);
    const svg = section(),
      scale = Number(svg.match(/data-scale="1:(\d+)"/)[1]);
    const rects = poche(svg)
      .map((c) => c.match(/^M([-\d.]+) ([-\d.]+)H([-\d.]+)V([-\d.]+)/))
      .filter(Boolean)
      .map(([, x, y, X, Y]) => [Math.abs(X - x) * scale, Math.abs(Y - y) * scale]);
    // A door casing can split the lintel into multiple adjacent rectangles.
    const body = rects.slice(1, -1);
    assert(body.every(([width]) => Math.abs(width - t) < 0.2));
    near(
      body.reduce((sum, [, z]) => sum + z, 0),
      i % 2 ? s + h - wh : h - dh,
      0.2,
    );
    if (i % 2) near(body[0][1], s, 0.2);
    if (!i)
      say(
        "wall",
        bounds(wall),
        "volume",
        volume(wall),
        "section rectangles",
        rects.map((a) => a.map(round)),
      );
  });
}
for (let q = 0; q < 72; q++) {
  const degrees = q * 5 + 1,
    theta = (degrees * Math.PI) / 180;
  const x = 3000 + Math.round(2800 * Math.cos(theta)),
    y = Math.round(2800 * Math.sin(theta));
  if (Math.abs(y) <= 200) continue; // shallow intersections can truncate a free end
  const src = plan(base + "\n  wall id=v partition thickness 120 { (3000,0) (" + x + "," + y + ") }");
  test("joint-" + degrees, src, ({ node }) => {
    const len = Math.hypot(x - 3000, y);
    const a = node("wall", "w"),
      b = node("wall", "v");
    near(volume(a), 3600000000);
    near(volume(b), 120 * 3000 * (len - (100 * len) / Math.abs(y)), 100000);
    // The branch centre at a line 0.05 mm beyond the main wall must be solid.
    const at = (z) => [3000 + (z * (x - 3000)) / y, z];
    for (const off of [-0.05, 0.05]) {
      const p = at(Math.sign(y) * (100 + off));
      assert.equal(vertical(a, ...p).length, off < 0 ? 1 : 0);
      assert.equal(vertical(b, ...p).length, off > 0 ? 1 : 0);
    }
  });
}

const arcWall = "height 3100 wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 2000 cw }";
for (const [kind, clause, lo, hi] of [
  ["bare", "", 0, 0],
  ["door", "head 2200", 0, 2200],
  ["opening", "head 2400", 0, 2400],
  ["window", "sill 750 head 2100", 750, 2100],
]) {
  const op = clause ? kind + " id=a on w at center width 900 " + clause : "";
  test(
    "curve-" + kind,
    plan([arcWall, op, "section A (2000,-2500)->(2000,500) look east"].join("\n  ")),
    ({ node, section, say, d }) => {
      // Exact integral of sqrt(r²-x²) from -450 to +450, for parallel jambs.
      const strip = (r) => 450 * Math.sqrt(r * r - 450 * 450) + r * r * Math.asin(450 / r);
      const cut = kind === "window" ? 900 * 200 : strip(2100) - strip(1900);
      const expected = Math.PI * 2000 * 200 * 3100 - cut * (hi - lo);
      const w = node("wall"),
        actual = volume(w);
      near(actual, expected, 0.005 * expected);
      const z = vertical(w, 2000, -2000)
        .flat()
        .sort((a, b) => a - b);
      assert.deepEqual(z, lo ? [0, lo, hi, 3100] : [hi, 3100]);
      if (op) assert.equal(d[kind + "s"][0].width, 900);
      const depth = hits(w, 2, 2000, 2875).flat();
      near(depth[0], -2100, 2.01);
      near(depth[1], -1900, 2.01);
      say("Y", z, "volume", round(actual), "ideal", round(expected), "section", poche(section()).slice(1, 3));
    },
  );
}

for (const t of [0, 100, 200, 300]) {
  const ghost = t ? "wall id=g partition thickness " + t + " height 2500 status demolish { (3000,0) (3000,3000) }" : "";
  test(
    "ghost-" + t,
    plan(["height 3000", base, "door id=a on w at 3000 width 1000 head 2100", ghost, sectionAt(3011)].join("\n  ")),
    ({ d, node, mesh, say, section }) => {
      const w = node("wall", "w");
      near(volume(w), 200 * (6000 * 3000 - 1000 * 2100));
      assert.deepEqual(vertical(w, 3011, 0), [[2100, 3000]]);
      const ledger = mesh.assumptions.filter((a) => a.rule === "wall-demolish-overlap");
      assert.equal(ledger.length, t > 200 ? 1 : 0);
      const cut = poche(section()).map((path) => {
        const [, x, y, X, Y] = path.match(/^M([\d.]+) ([\d.]+)H([\d.]+)V([\d.]+)/);
        return [round(X - x), round(Y - y)];
      });
      if (!t) ghostCut = cut;
      else {
        const g = node("wall", "g", "demolish");
        assert.equal(g.extras.status, "demolish");
        assert.deepEqual(bounds(g)[1], [0, d.heights.walls.find((w) => w.id === "g").height]);
        assert.deepEqual(bounds(g)[2], [t > 200 ? -t / 2 : 100, 3000]);
        if (ghostCut) assert.deepEqual(cut, ghostCut);
        say(
          "depth",
          bounds(g)[2],
          "overlap",
          ledger.map((a) => a.value),
        );
      }
    },
  );
}
let ghostCut;

for (const mode of ["stack", "skip", "polygon"]) {
  const up = "    stair id=s at (1200,600) size 900x3000 dir up";
  const hole = "    void id=v at (1200,600) size 900x3000";
  const src =
    mode === "skip"
      ? read("stack")
          .replace(up, hole)
          .replace("  }\n  level 0", up + "\n  }\n  level 0")
      : mode === "polygon"
        ? read("stack").replace(hole, "    void id=v polygon (1200,600) (2100,600) (2100,3600) (1200,3600)")
        : read("stack");
  test(mode, src, ({ d, node, nodes, say, section }) => {
    const levels = [-1, 0, 2],
      floors = [0, 2570, 5690],
      thickness = [200, 140, 180];
    const svg = section(),
      figures = svg.match(/[-+±]\d+\.\d{3} 层 Level -?\d+/g);
    assert.deepEqual(figures, ["-2.570 层 Level -1", "±0.000 层 Level 0", "+3.120 层 Level 2"]);
    for (const [i, level] of levels.entries()) {
      const e = floors[i],
        slab = node("slab", undefined, undefined, level),
        floor = node("floor", "r", undefined, level);
      const voidHere = i === 2 || (mode === "skip" && i === 1);
      const cut = voidHere ? 900 * 3000 : 0;
      assert.equal(d.levels[i].heights.elevation, e - 2570);
      assert.deepEqual(bounds(slab)[1], [e - thickness[i], e]);
      assert.deepEqual(bounds(node("wall", "w", undefined, level))[1], [e, e + [2430, 2940, 2900][i]]);
      near(volume(slab), (6200 * 4200 - cut) * thickness[i]);
      near(volume(floor), (6000 * 4000 - cut) * 5);
      for (const x of [1199, 1201, 1555, 2099, 2101]) {
        const open = voidHere && x > 1200 && x < 2100;
        for (const n of [floor, slab]) assert.equal(vertical(n, x, 1477).length, open ? 0 : 1);
      }
    }
    const first = mode === "skip" ? 0 : 1,
      rise = 5690 - floors[first];
    const fact = describe(src, { facts: ["stairs"] }).levels[first].stairs[0];
    const stair = node("stair", "s", undefined, levels[first]);
    assert.equal(nodes.filter((n) => n.kind === "stair" && !n.part).length, 1);
    assert.equal(fact.risers, 12);
    near(fact.riser_mm, rise / 12);
    assert.equal(stair.extras.rise_mm, rise);
    const treads = stair.shells.map((s) => bounds({ shells: [s] })[1][1]).sort((a, b) => a - b);
    assert.equal(treads.length, fact.treads);
    for (const [j, z] of treads.entries()) near(z, 5 + floors[first] + ((j + 1) * rise) / 12);
    say(
      "levels",
      figures,
      "rise",
      rise,
      "tread tops",
      span(treads),
      "upper slab",
      volume(node("slab", undefined, undefined, 2)),
    );
  });
}

const light = "roof_window id=z at (1000,1000) width 800 length 1200";
const forms = {
  gable: "ridge x",
  hip: "edges eave eave eave eave",
  mono: "rise up",
  dormer: "ridge x",
  light: "ridge x",
  removed: "ridge x",
};
const tan = (a) => Math.tan((Math.PI * a) / 180);
for (const [kind, form] of Object.entries(forms)) {
  for (const a of kind === "dormer"
    ? [25, 30, 35, 40, 45, 50]
    : kind === "removed"
      ? [30]
      : [10, 15, 20, 25, 27.5, 30, 33, 35, 38, 40, 42.5, 45, 50, 55, 60]) {
    const lights = kind === "light" || kind === "removed";
    const extra =
      kind === "dormer"
        ? "dormer up 2000 4000 eaves 3400 pitch 5"
        : lights
          ? light + (kind === "removed" ? " status demolish" : "")
          : "";
    const src = plan(
      [
        "height 3120",
        ring,
        room,
        "roof overhang 300 " + form + " pitch " + a + " eaves 2800 " + extra,
        sectionAt(lights ? 1000 : 3000),
      ].join("\n  "),
    );
    test(kind + "-" + a, src, ({ node, nodes, d, say, section, mesh }) => {
      const roofs = nodes.filter((n) => n.kind === "roof" && n.id === "roof_1");
      const wall = node("wall");
      const samples = [
        [3011, 13],
        [17, 1670],
        [5989, 1666],
        [3312, 4020],
        [2110, 10],
        [2140, 21],
        [2090, 32],
      ];
      const at = (x, y) =>
        roofs
          .flatMap((n) => vertical(n, x, y))
          .flat()
          .sort((a, b) => a - b);
      for (const [x, y] of samples) {
        const top = Math.max(...vertical(wall, x, y).flat());
        const [under] = at(x, y);
        near(top, under, 0.1);
        if (x === 3011) {
          const rise = kind === "mono" ? 4100 - y : y + 100;
          const wanted = kind === "dormer" ? 3400 + rise * tan(5) : 2800 + rise * tan(a);
          near(top, wanted - 150, 0.01);
          if (a === 30) say("wall top", top, "roof bottom", under, "ideal", round(wanted - 150));
        }
      }
      if (kind === "dormer") {
        const y = 300; // 400 mm from the eave, before the valley even at 50°
        near(at(3000, y)[1], 3400 + (y + 100) * tan(5), 0.01);
        near(at(1850, y)[1], 2800 + (y + 100) * tan(a), 0.01);
        const cheek = node("roof", "roof_1", "cheek");
        for (const x of [2010, 3990]) {
          const band = vertical(cheek, x, y).flat();
          near(band[0], 2800 + (y + 100) * tan(a) - 150, 0.01);
          near(band[1], 3400 + (y + 100) * tan(5) - 150, 0.01);
        }
      }
      if (kind === "light") {
        assert.deepEqual(d.roof_windows[0].at, { x: 1000, y: 1000 });
        const cos = Math.cos((Math.PI * a) / 180);
        const glass = node("roof", "z", "glass"),
          frame = node("roof", "z", "frame");
        assert.deepEqual(at(1000, 1000), []);
        assert.deepEqual(vertical(frame, 1000, 1000), []);
        const [lo, hi] = vertical(glass, 1000, 1000).flat();
        near(hi - lo, 16);
        near(hi, 2800 + 1100 * tan(a), 0.01);
        near(volume(glass), 720 * 1120 * cos * 16, 35);
        near(volume(frame), (800 * 1200 - 720 * 1120) * cos * 150, 340);
        const full = 6800 * 4800 * 150;
        near(
          roofs.reduce((s, n) => s + volume(n), 0),
          full - 800 * 1200 * cos * 150,
          200,
        );
      }
      if (kind === "removed") {
        assert(!nodes.some((n) => n.id === "z"));
        assert(mesh.assumptions.some((a) => a.rule === "roof-window-demolish-omitted"));
        near(at(1000, 1000)[1] - at(1000, 1000)[0], 150);
      }
      if (a === 30) {
        const svg = section(),
          scale = Number(svg.match(/data-scale="1:(\d+)"/)[1]);
        const floorY = Number(poche(svg)[0].split(" ")[1].split("H")[0]);
        // The highest drawn cut point is the ridge (mono-pitch peaks at its far overhang).
        const screenY = poche(svg).flatMap((path) => {
          // The section's absolute M/L commands can carry multiple x,y pairs.
          const ys = [];
          for (const [, command, coords] of path.matchAll(/([MLHV])([0-9. -]+)/g)) {
            const values = coords.trim().split(/\s+/).map(Number);
            if (command === "V") ys.push(...values);
            if (command === "L" || command === "M") ys.push(...values.filter((_, k) => k % 2 === 1));
          }
          return ys;
        });
        if (kind !== "mono") {
          const ridge = 2800 + 2100 * tan(a);
          near((floorY - Math.min(...screenY)) * scale, ridge, 0.15);
        }
      }
    });
  }
}

for (const left of [3000, 2999]) {
  test("lift-" + left, read("lift").replace("2999", String(left)), ({ r, node, d, flag, say }) => {
    const floor = vertical(node("floor", "b"), 4015, 1088).flat();
    const leg = vertical(node("furniture", "f"), 4015, 1088)[0];
    say(
      "room",
      d.furniture[0].room,
      "finish",
      floor,
      "leg",
      leg,
      r.warnings.map((w) => w.code),
    );
    flag("F1", leg[0] < floor[1]);
  });
}
for (const ground of [0, -600]) {
  test("mount" + ground, read("mount").replace("-600", String(ground)), ({ mesh, node, say }) => {
    const tv = bounds(node("furniture", "t"))[1],
      mirror = bounds(node("furniture", "m"))[1];
    assert.deepEqual(tv, [ground + 1030, ground + 1705]);
    assert.deepEqual(mirror, [ground + 1105, ground + 1905]);
    say(
      "TV",
      tv,
      "mirror",
      mirror,
      "ledger",
      mesh.assumptions.filter((a) => a.rule.includes("mount")).map((a) => [a.field, a.value]),
    );
  });
}

// Fixed list so future catalogue changes do not silently change the sample.
const words = (
  "bed sofa table rug wardrobe fridge counter kitchen_sink stove shower wc basin nightstand armchair loveseat " +
  "coffee_table tv_unit chair stool bench desk office_chair bookshelf sofa_l chaise piano bunk_bed crib dresser vanity " +
  "fireplace radiator sideboard tv coat_rack shoe_cabinet mirror floor_lamp side_table console_table ottoman bean_bag " +
  "display_cabinet folding_screen daybed wall_art bathtub oven dishwasher island upper_cabinet washer dryer bidet " +
  "urinal laundry_sink water_heater range_hood microwave bar_counter pantry towel_rail wall_ac condenser chest_freezer " +
  "wine_fridge plant tree conifer shrub hedge bbq outdoor_table outdoor_chair umbrella sun_lounger car bicycle motorcycle " +
  "hot_tub swing trampoline bin mailbox ev_charger pergola sandpit fire_pit shed clothesline palm flower_bed boulder " +
  "picnic_table slide bollard bike_rack raised_bed pool garden_gate gazebo greenhouse climber bamboo potted_tree " +
  "stepping_stones meeting_table reception_desk filing_cabinet locker pool_table treadmill whiteboard printer server_rack " +
  "hospital_bed workstation"
).split(" ");
const mounts = {
  mirror: 1100,
  upper_cabinet: 1400,
  urinal: 350,
  range_hood: 1600,
  towel_rail: 200,
  wall_ac: 2100,
  whiteboard: 900,
  tv: 1700 - (1200 * 9) / 16,
  wall_art: 1900 - (1200 * 3) / 4,
};
const originals = new Map();
for (const [turn, reflect] of [
  [0, false],
  [90, false],
  [180, false],
  [270, false],
  [90, true],
]) {
  const wide = turn % 180 === 0,
    w = wide ? 1200 : 700,
    h = wide ? 700 : 1200;
  const handed = ["sofa_l", "chaise", "piano", "reception_desk", "bicycle", "motorcycle"];
  const pieces = words.map((word, i) => ({
    word,
    id: "f" + i,
    x: (i % 12) * 2200 + 200,
    y: Math.floor(i / 12) * 2200 + 200,
    mirror: reflect && handed.includes(word),
  }));
  const src = plan(
    [
      "wall id=w exterior thickness 200 { (0,0) (27000,0) (27000,22000) (0,22000) close }",
      "room id=r at (0,0) size 27000x22000",
      ...pieces.map(
        (p) =>
          "furniture id=" +
          p.id +
          " " +
          p.word +
          " at (" +
          p.x +
          "," +
          p.y +
          ") size " +
          w +
          "x" +
          h +
          " rotate " +
          turn +
          (p.mirror ? " mirror" : ""),
      ),
    ].join("\n  "),
  );
  test(reflect ? "mirror" : "turn-" + turn, src, ({ d, node, say, mesh }) => {
    const top = bounds(node("floor"))[1][1];
    for (const p of pieces) {
      const n = node("furniture", p.id),
        b = bounds(n);
      assert.equal(d.furniture.find((f) => f.id === p.id).rotate ?? 0, turn);
      assert.deepEqual(
        [b[0], b[2]],
        [
          [p.x, p.x + w],
          [p.y, p.y + h],
        ],
      );
      near(b[1][0] - top, mounts[p.word] ?? 0);
      const ledger = mesh.assumptions.find((a) => a.field === "height_mm(" + p.word + ")");
      near(b[1][1] - top, ledger.value);
      // Undo the plan turn and reflection on every vertex. Compare to the zero-degree build.
      const local = n.shells
        .flatMap(vertices)
        .map(([X, Y, Z]) => {
          const x = X - 1000 * (p.x + w / 2),
            z = Z - 1000 * (p.y + h / 2);
          const [u, v] = [
            [x, z],
            [z, -x],
            [-x, -z],
            [-z, x],
          ][turn / 90];
          return [p.mirror ? -u : u, Y, v].join(",");
        })
        .sort();
      if (!turn) originals.set(p.word, local);
      else if (originals.has(p.word)) assert.deepEqual(local, originals.get(p.word), p.word);
      if (p.word === "bed") {
        const high = n.shells.flatMap(vertices).filter((q) => q[1] === 1005000);
        const edges = [
          (q) => q[2] / 1000 - p.y,
          (q) => p.x + w - q[0] / 1000,
          (q) => p.y + h - q[2] / 1000,
          (q) => q[0] / 1000 - p.x,
        ];
        assert(high.length && high.every((q) => edges[turn / 90](q) <= 70));
      }
    }
    say("fixtures", pieces.length, "mirror requests", pieces.filter((p) => p.mirror).length);
  });
}

// Run all cases or a list of exact names.
const filter = process.argv.slice(2);
if (filter[0] === "--source") {
  const one = cases.find((c) => c.name === filter[1]);
  assert(one, "Unknown case");
  process.stdout.write(one.src);
  process.exitCode = 0;
} else if (filter[0] === "--list") {
  console.log(cases.map((c) => c.name).join("\n"));
} else {
  const selected = cases.filter((c) => !filter.length || filter.includes(c.name));
  assert(selected.length && filter.every((f) => selected.some((c) => c.name === f)));
  assert.equal(new Set(selected.map((c) => c.src)).size, selected.length);
  for (const c of selected) run(c);
  console.log(JSON.stringify(totals));
  assert.equal(totals.flat + totals.badEdges + totals.nonpositive, 0);
}
