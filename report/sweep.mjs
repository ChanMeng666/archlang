import { compile, describe, resolve } from "../dist/index.js";
import { dist, inside, measure, path, point, polar, round, swingError } from "./reference.mjs";

const wrap = (lines) => 'plan "Test" {\n  units mm\n  ' + lines.join("\n  ") + "\n}\n";
const pt = ([x, y]) => "(" + x + "," + y + ")";
const cents = (x) => Math.round(x * 100) / 100;
const shift = (p, v, k) => p.map((x, i) => x + k * v[i]);
const middle = (a, b) => a.map((x, i) => (x + b[i]) / 2);
const differences = (a, b) => Object.keys(b).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));

// Walk sampled segments by length. Interpolate within the one containing the station.
function walk(line) {
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run.at(-1) + dist(line[i - 1], line[i]));
  const length = run.at(-1);
  function at(mm) {
    let i = 1;
    while (run[i] < mm && i < run.length - 1) i++;
    const t = (mm - run[i - 1]) / (run[i] - run[i - 1]);
    return line[i].map((v, j) => line[i - 1][j] * (1 - t) + v * t);
  }
  return { length, at };
}
function measurements(src, outline, net, run) {
  const c = compile(src);
  if (c.errors.length) throw Error(JSON.stringify(c.errors) + " " + src);
  const els = resolve(c.ast).ir.elements;
  const d = describe(src, { facts: ["quantities"] });
  const q = d.quantities.rooms[0],
    r = d.rooms[0];
  const [a, p] = measure(outline),
    [b, s] = measure(net);
  const actual = {
    area: r.area_m2,
    net: r.net_area_m2,
    perimeter: q.perimeter_centreline_mm,
    netPerimeter: q.perimeter_net_mm,
    wall: d.quantities.walls[0].length_centreline_mm,
  };
  const expected = {
    area: cents(a),
    net: cents(b),
    perimeter: Math.round(p),
    netPerimeter: Math.round(s),
    wall: Math.round(run),
  };
  return { actual, expected, d, els, nodes: c.scene.nodes };
}
function compare(actual, expected, stats) {
  return [differences(actual, expected), { actual, expected, ...stats }];
}

function slant(test, name, u, v, t, ox, oy) {
  // Orthogonal 3-4-5 frame. The four oblique lines offset independently.
  const p = (i, j) => [ox + (0.8 * i - 0.6 * j), oy + (0.6 * i + 0.8 * j)];
  const box = (h) => [p(h, h), p(u - h, h), p(u - h, v - h), p(h, v - h)];
  const outline = box(0),
    ring = outline.map(pt).join(" ");
  const span = pt(p(0, v / 2)) + "->" + pt(p(u, v / 2));
  const src = wrap([
    "wall exterior thickness " + t + " { " + ring + " close }",
    "room id=r polygon " + ring,
    "dim clear " + span,
    "dim faces " + span,
  ]);
  test(name, src, (s) => {
    const { actual, expected, els } = measurements(s, outline, box(t / 2), 2 * (u + v));
    actual.dims = els.filter((e) => e.kind === "dim").map((e) => round(dist(point(e.from), point(e.to))));
    expected.dims = [u - t, u + t];
    return compare(actual, expected);
  });
}

function curved(test, name, kind, r, t, sign, dp, wp, leaf, half) {
  const full = kind === "circle" || kind === "ring",
    bow = kind === "bow";
  const cw = sign > 0 ? "cw" : "ccw";
  const arc = " radius " + r + " " + cw;
  const a = bow ? half : r;
  const wall = bow
    ? "(" + -a + ",0) arc (" + a + ",0)" + arc
    : "(" + r + ",0) arc (" + -r + ",0)" + arc + (full ? " arc (" + r + ",0)" + arc : "");
  const tail = bow
    ? [
        [a, 3600],
        [-a, 3600],
      ]
    : [];
  const room = kind === "circle" ? "circle at (0,0) radius " + r : "polygon " + [wall, ...tail.map(pt)].join(" ");
  const double = leaf === "double",
    width = double ? 1200 : 800;
  const lines = [
    "wall id=w exterior thickness " + t + " { " + wall + " }",
    "room id=r " + room,
    "door id=d " +
      (double ? "double " : "") +
      "on w at " +
      dp +
      "% width " +
      width +
      (double ? "" : " hinge " + leaf) +
      " swing into r",
    "window id=v on w at " + wp + "% width 600",
  ];
  if (!bow) lines.push("dim radius w" + (full ? " segment 0" : ""));
  if (kind === "circle") lines.push("dim diameter r");
  test(name, wrap(lines), (src) => {
    const cy = bow ? Math.sqrt(r * r - a * a) : 0;
    const alpha = bow ? Math.asin(a / r) : 0;
    const theta = bow ? 2 * alpha : sign * Math.PI * (full ? 2 : 1);
    const start = bow ? -Math.PI / 2 - alpha : 0;
    const curve = (rho) => path((u) => polar(0, cy, rho, start + u * theta));
    const poly = curve(r),
      line = walk(poly);
    const outline = poly.concat(tail);
    // At the free ends of a bow the inner arc returns radially to the source vertices.
    const net = curve(r - t / 2).concat(bow ? [poly.at(-1), ...tail, poly[0]] : []);
    const { actual, expected, els, d, nodes } = measurements(src, outline, net, line.length);
    const door = els.find((e) => e.kind === "door"),
      win = els.find((e) => e.kind === "window");
    const D = (line.length * dp) / 100,
      W = (line.length * wp) / 100;
    const center = line.at(D),
      window = line.at(W);
    const pos = Math.max(dist(point(door.at), center), dist(point(win.at), window));
    // Infer tangent and room side from dense samples and point-in-polygon probes.
    function face(station) {
      const p = line.at(station);
      const u = line.at(station - 2),
        v = line.at(station + 2);
      const dir = v.map((x, j) => (x - u[j]) / dist(u, v));
      const n = [-dir[1], dir[0]];
      const plus = inside(shift(p, n, t), outline),
        minus = inside(shift(p, n, -t), outline);
      if (plus === minus) throw Error("ambiguous reference " + name);
      return plus ? n : n.map((x) => -x);
    }
    const normal = face(D);
    face(W);
    actual.between = d.doors[0].between;
    expected.between = ["exterior", "r"];
    actual.windowRoom = d.windows[0].room;
    expected.windowRoom = "r";
    // Intersect perpendicular jambs with the sampled arc by bisection on station.
    const tangent = [normal[1] * sign, -normal[0] * sign];
    function jamb(target) {
      let lo = D - width,
        hi = D + width;
      for (let k = 0; k < 32; k++) {
        const m = (lo + hi) / 2,
          p = line.at(m);
        if ((p[0] - center[0]) * tangent[0] + (p[1] - center[1]) * tangent[1] < target) lo = m;
        else hi = m;
      }
      return line.at((lo + hi) / 2);
    }
    const l = jamb(-width / 2),
      h = jamb(width / 2),
      mid = middle(l, h);
    const pairs = double
      ? [
          [l, mid],
          [h, mid],
        ]
      : leaf === "left"
        ? [[l, h]]
        : [[h, l]];
    const swings = nodes.filter((n) => n.layer === "doors" && n.prim.t === "arc");
    const error = pairs.reduce(
      (err, [p, q], i) => Math.max(err, swingError(swings[i].prim, p, q, shift(p, normal, dist(p, q)))),
      0,
    );
    let windowError = 0;
    for (const rho of [r - t / 2, r + t / 2]) {
      const edge = nodes.find(
        (n) => n.layer === "windows" && n.prim.t === "arc" && Math.abs(n.prim.r - rho) < 0.001,
      ).prim;
      const onFace = (station) => shift([0, cy], [line.at(station)[0], line.at(station)[1] - cy], rho / r);
      windowError = Math.max(
        windowError,
        dist(point(edge.start), onFace(W - 300)),
        dist(point(edge.end), onFace(W + 300)),
      );
    }
    const dims = els.filter((e) => e.kind === "dim");
    actual.dims = dims.map((e) => [e.text, round(dist(point(e.from), point(e.to)))]);
    expected.dims = bow ? [] : [["R" + r, r]];
    if (kind === "circle") expected.dims.push(["φ" + 2 * r, 2 * r]);
    const leader = bow ? 0 : dist(point(dims[0].to), line.at(line.length / (full ? 4 : 2)));
    const stats = { station: round(pos), windowEdge: round(windowError), swing: round(error), leader: round(leader) };
    for (const [k, v] of Object.entries(stats)) {
      actual[k] = v <= 0.05;
      expected[k] = true;
    }
    return compare(actual, expected, stats);
  });
}

export function sweep(test) {
  let state = 27;
  const pick = (n) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((n * state) / 4294967296);
  };
  for (let i = 0; i < 24; i++) {
    const t = [100, 160, 200, 300][pick(4)];
    slant(test, "slant-" + i, 3000 + 10 * pick(650), 3000 + 10 * pick(550), t, pick(10000), pick(10000));
    for (const kind of ["circle", "ring", "half", "bow"]) {
      const bow = kind === "bow",
        full = kind === "circle" || kind === "ring";
      const r = bow ? [120000, 1000000, 12000000, 33000000][i % 4] : 2500 + pick(7000);
      const sign = bow ? 1 : i % 2 ? 1 : -1;
      const dp = full ? 6 + pick(37) : 20 + pick(17),
        wp = full ? 55 + pick(40) : 65 + pick(15);
      curved(test, kind + "-" + i, kind, r, t, sign, dp, wp, ["left", "right", "double"][i % 3], 2500 + pick(1800));
    }
  }
}

// A half circle between a tangent and a nearly tangent line.
// The return leans inward by 1 mm over 3000 mm.
export function mixed(test, src) {
  test("mixed", src, (source) => {
    const arch = (r) => path((u) => polar(0, 0, r, Math.PI * (1 + u)));
    const outline = [[-3000, 3000], ...arch(3000), [2999, 3000]];
    const right = (y) => 3000 - 100 * Math.hypot(1, 1 / 3000) - y / 3000;
    // Trim the inner arc at the inward-offset line x+y/3000=constant.
    const net = arch(2900);
    const end = net.pop(),
      prev = net.at(-1);
    const a = right(prev[1]) - prev[0],
      b = right(end[1]) - end[0];
    if (a < 0 || b > 0) throw Error("inset cut outside last interval");
    net.push(
      prev.map((x, i) => x + ((end[i] - x) * a) / (a - b)),
      [right(2900), 2900],
      [-2900, 2900],
    );
    const run = walk([...outline, outline[0]]);
    const { actual, expected, els, d } = measurements(source, outline, net, run.length);
    const door = point(els.find((e) => e.kind === "door").at);
    const win = point(els.find((e) => e.kind === "window").at);
    const pos = Math.max(dist(door, run.at(5000)), dist(win, run.at(run.length / 2)));
    const probes = [door, win].map((p) => inside(shift(p, p, -200 / 3000), outline));
    if (!probes.every(Boolean)) throw Error("mixed reference");
    actual.station = pos < 0.05;
    expected.station = true;
    actual.between = d.doors[0].between;
    expected.between = ["exterior", "r"];
    actual.windowRoom = d.windows[0].room;
    expected.windowRoom = "r";
    return compare(actual, expected, { station: round(pos), door: door.map(round), window: win.map(round) });
  });
}
