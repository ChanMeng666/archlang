// Independent survey geometry. Screen coordinates in millimetres.
export const seed = 0x17ace551;
export const families = [
  "split",
  "survey",
  "tee",
  "snap",
  "slot",
  "return",
  "elbow",
  "bevel",
  "bay",
  "chord",
  "step",
  "post",
];
export const frames = {
  plain: ([x, y]) => [x, y],
  turn: ([x, y]) => [-y, x],
  flip: ([x, y]) => [-x, y],
};
export const rect = (x, y, X, Y) => [
  [x, y],
  [X, y],
  [X, Y],
  [x, Y],
];
export function box(ps) {
  const x = ps.map((p) => p[0]),
    y = ps.map((p) => p[1]);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}
const cross = ([x, y], [u, v]) => x * v - y * u;
const sub = ([x, y], [u, v]) => [x - u, y - v];
const plus = ([x, y], [u, v], k) => [x + u * k, y + v * k];
// Intersect independent parallel offset lines at each corner, including reflex corners.
function offset(ring, dist) {
  const lines = ring.map((p, i) => {
    const v = sub(ring[(i + 1) % ring.length], p);
    return [plus(p, [-v[1], v[0]], dist[i] / Math.hypot(...v)), v];
  });
  return lines.map(([p, v], i) => {
    const [q, u] = lines.at(i - 1);
    return plus(p, v, cross(sub(q, p), u) / cross(v, u)).map((z) => Math.round(z * 1e6) / 1e6);
  });
}
export function make(index) {
  let state = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  const draw = (n) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return Math.floor(((state >>> 0) * n) / 4294967296);
  };
  const family = families[index % families.length];
  const pick = (a) => a[draw(a.length)];
  const m = { family, index, walls: [], rooms: [], ops: [], bands: [], posts: [] };
  const mode = pick(["face", "line", "bite"]);
  const inset = (t) => (mode === "face" ? t / 2 : mode === "line" ? 0 : t / 2 - 10);
  const W = 6800 + draw(81) * 20,
    H = 4800 + draw(81) * 20,
    X = W / 2 + pick([-200, 0, 200]);
  const thick = (n, first = 300 + draw(61) * 10) => {
    const ts = new Set([first]);
    while (ts.size < n) ts.add(300 + draw(61) * 10);
    return [...ts];
  };
  const add = (kind, id, at, width, wall, owner, off = 0) => m.ops.push({ kind, id, at, width, wall, owner, off });
  const room = (id, points, use = "bath", poly = false, arc = 0) => m.rooms.push({ id, points, use, poly, arc });
  const sides = (ring, t) => {
    const inner = offset(
        ring,
        t.map((a) => a / 2),
      ),
      outer = offset(
        ring,
        t.map((a) => -a / 2),
      );
    m.outer = outer;
    ring.forEach((a, i) => {
      const j = (i + 1) % ring.length;
      m.walls.push({ id: "w" + i, t: t[i], a, b: ring[j] });
      m.bands.push([outer[i], outer[j], inner[j], inner[i]]);
    });
  };
  if (index >= 3600) {
    m.family = "cross";
    m.mode = "line";
    const k = 340 + draw(171),
      cx = 4500,
      cy = 3000 + 3 * k;
    const host = 60 + 10 * draw(25),
      t = 60 + 10 * draw(25);
    sides(rect(0, 0, 9000, 6000), thick(4));
    const point = [cx - 4 * k, 3000];
    m.walls.push(
      { id: "p", t: host, a: [0, 3000], b: [9000, 3000], inside: true },
      { id: "q", t, a: [cx - 5 * k, cy], b: [cx + 5 * k, cy], inside: true, arc: 5 * k, split: point },
    );
    m.bands.push(rect(0, 3000 - host / 2, 9000, 3000 + host / 2));
    m.cross = { cx, cy, r: 5 * k, t };
    room("a", rect(0, 0, 9000, 3000), "living");
    room("b", rect(0, 3000, 9000, 6000), "bedroom");
    add("door", "i", point, 800 + 10 * draw(21), "p", ["a", "b"]);
    add("door", "d", [1300, 0], 900, "w0", "a");
    add("window", "g", [6450, 6000], 1200, "w2", "b");
  } else if (family === "elbow" || family === "bevel" || family === "step") {
    const el = family === "elbow",
      cut = family === "bevel";
    const ring = el
      ? [
          [0, 0],
          [W, 0],
          [W, H - 2300],
          [X, H - 2300],
          [X, H],
          [0, H],
        ]
      : cut
        ? [
            [0, 0],
            [W - 2400, 0],
            [W, 1800],
            [W, H],
            [0, H],
          ]
        : [
            [0, 0],
            [W - 2200, 0],
            [W - 2200, -450],
            [W, -450],
            [W, H],
            [0, H],
          ];
    const t = thick(ring.length, 300 + draw(11) * 10);
    if (family === "step") {
      t.splice(0, 6, 600, 320, 400, 450, 500, 550);
    }
    sides(ring, t);

    room(
      "a",
      offset(
        ring,
        t.map((a) => (family === "step" ? 0 : cut ? 0 : inset(a))),
      ),
      "bath",
      true,
    );
    add("door", "d", [1500, 0], 900, "w0", "a");
    add("window", "g", cut ? [W - 1200, 900] : [W - 1100, el ? H - 2300 : -450], 800, cut ? "w1" : "w2", "a");
    m.mode = el ? mode : "line";
  } else if (family === "bay" || family === "chord") {
    const [n, e, s, w] = thick(4),
      r = W / 2;
    const curved = family === "bay";
    m.arc = r;
    rect(0, 0, W, H).forEach((a, i) => {
      m.walls.push({ id: "w" + i, a, b: rect(0, 0, W, H)[(i + 1) % 4], t: [n, e, s, w][i], arc: i === 0 ? r : 0 });
    });
    // Tangent square ends at the two spring points. The bottom corners mitre.
    m.bands.push(
      rect(-w / 2, -w / 2, w / 2, H + s / 2),
      rect(W - e / 2, -e / 2, W + e / 2, H + s / 2),
      rect(-w / 2, H - s / 2, W + e / 2, H + s / 2),
    );
    m.bands.push(rect(-n / 2, 0, n / 2, n / 2), rect(W - n / 2, 0, W + n / 2, n / 2));
    room("a", rect(0, 0, W, H), "bath", curved, curved ? r : 0);
    add("window", "g", [r, -r], 1000, "w0", "a");
    add("door", "d", [r, H], 900, "w2", "a");
    m.mode = "line";
  } else {
    const thin = ["slot", "return", "tee", "snap", "post"].includes(family);
    const [n, e, s, w] = thick(4, family === "return" ? 400 : thin ? 300 + draw(11) * 10 : undefined);
    const t = family === "slot" ? 60 : 60 + 10 * draw(25);
    const f = family === "return" ? "face" : family === "slot" ? "line" : mode;
    const edge = (a) => (f === "line" ? 0 : a / 2 - (f === "bite" ? 10 : 0));
    m.mode = f;
    sides(rect(0, 0, W, H), [n, e, s, w]);
    if (family === "return" || family === "post") {
      room("a", rect(edge(w), edge(n), W - edge(e), H - edge(s)));
      if (family === "return") {
        // A small window near the return, entirely in front of the floor.
        add("window", "g", [w / 2 + pick([150, 180, 200, 220, 250]), 0], 240, "w0", "a");
        add("door", "d", [X, H], 900, "w2", "a");
      } else {
        const block = draw(2);
        m.posts.push(rect(X - 450 + (block ? 0 : 1400), n / 2, X + 450 + (block ? 0 : 1400), n / 2 + 300));
        add("door", "d", [X, 0], 900, "w0", "a", -800);
        add("window", "g", [W - 1300, 0], 900, "w0", "a", -720);
        m.block = !!block;
      }
    } else {
      const jitter = () => pick([-40, -30, -20, -10, 10, 20, 30, 40]);
      const tee = family === "tee" || family === "snap";
      const y = tee ? n / 2 + pick([0, 10, 20, 30, 40]) : family === "survey" ? jitter() : 0;
      const end = H + (family === "survey" ? jitter() : 0);
      m.walls.push({ id: "p", t, a: [X, y], b: [X, end], inside: true });
      const meets = y - t / 2 <= n / 2;
      m.bands.push(rect(X - t / 2, meets ? y - t / 2 : y, X + t / 2, end + t / 2));
      room("a", rect(edge(w), edge(n), X - edge(t), H - edge(s)), family === "slot" ? "bedroom" : "bath");
      room("b", rect(X + edge(t), edge(n), W - edge(e), H - edge(s)), "living");
      add("door", "i", [X, H / 2], 800, "p", ["a", "b"]);
      const gap = family === "slot" ? 400 : pick([-40, 0, 40, 100, n / 2 - 10, n / 2, n / 2 + 50, 400]);
      add("door", "d", [X - t / 2 - gap - 450, 0], 900, "w0", "a", family === "snap" ? -850 : 0);
      add(
        "window",
        "g",
        [family === "slot" ? X + pick([160, 180, 190, 200, 220, 240]) : W - 1400, 0],
        family === "slot" ? 220 : 1000,
        "w0",
        "b",
      );
      m.nib = { meets, gap, need: n / 2, y };
      if (family === "survey") m.posts.push(rect(X + 500, 1200, X + 800, 1500));
    }
  }
  return m;
}
export function source(m, frame = "plain", profile = "all", split = false) {
  const tr = frames[frame],
    pt = (a) => "(" + tr(a).join(",") + ")";
  const end = (p, r) => (r ? "arc " + pt(p) + " radius " + r + (frame === "flip" ? " ccw" : " cw") : pt(p));
  const at = (ps) => {
    const [x, y, X, Y] = box(ps.map(tr));
    return "at (" + x + "," + y + ") size " + (X - x) + "x" + (Y - y);
  };
  const lines = m.walls.map(
    (w) =>
      "wall id=" +
      w.id +
      (w.inside ? " partition" : " exterior") +
      " thickness " +
      w.t +
      " status existing { " +
      pt(w.a) +
      " " +
      (split && w.split ? end(w.split, w.arc) + " " : "") +
      end(w.b, w.arc) +
      " }",
  );
  for (const r of m.rooms)
    lines.push(
      "room id=" +
        r.id +
        " " +
        (r.poly ? "polygon " + r.points.map((p, i) => end(p, i === 1 ? r.arc : 0)).join(" ") : at(r.points)) +
        " uses " +
        r.use,
    );
  for (const p of m.posts) lines.push("column id=c " + at(p));
  for (const o of m.ops) {
    const [x, y] = o.at;
    lines.push(
      o.kind +
        " id=" +
        o.id +
        " at " +
        pt([x, y + o.off]) +
        " width " +
        o.width +
        " wall " +
        o.wall +
        (o.kind === "door" ? (frame === "flip" ? " hinge left swing out" : " hinge left swing in") : ""),
    );
  }
  return 'plan "Survey" {\n  ' + [...lines, "dims auto " + profile].join("\n  ") + "\n}\n";
}
