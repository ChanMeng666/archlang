// Independent reference model. No compiler or geometry imports. All functions use
// the untransformed house. Plane order is north, south, west, east.
const radians = (p) => (p * Math.PI) / 180;
const rise = (p) => Number(Math.tan(radians(p)).toPrecision(15));
const sec = (p) => 1 / Math.cos(radians(p));
const sorted = (xs) => [...new Set(xs)].sort((a, b) => a - b);
const mid = (a, b) => (a + b) / 2;
export function model(params) {
  const { shape, mode, w, h, left, right, bar, t, over, verge, p, q, e, f, knee, slope, flat } = params;
  const rect = shape === "R",
    hip = mode.includes("hip"),
    mono = mode.includes("mono");
  const poly = mode.startsWith("poly"),
    lined = !poly;
  const dorm = mode.startsWith("dorm"),
    bare = mode === "dormBare";
  const gable = rect && !hip && !mono && !mode.includes("edges");
  const a = t / 2,
    pad = poly ? a : a + over,
    end = gable && !poly ? a + verge : pad;
  const A = w / 2 - 1000,
    B = w / 2 + 1000;
  const m = rise(p),
    n = rise(q),
    k = slope ?? m,
    l = slope ?? n;
  const sd = rise(10),
    de = e + 950,
    dc = 1800;
  const valley = -a + (de - e) / (m - sd);
  const ridge = -a + (f - e + n * (h + 2 * a)) / (m + n);
  // Offsets of a crossbar and its stem. For L the left edge continues through.
  function ring(x, y) {
    const pts = [
      [-x, -y],
      [w + x, -y],
    ];
    if (rect) return [...pts, [w + x, h + y], [-x, h + y]];
    pts.push([w + x, bar + y], [right + x, bar + y], [right + x, h + y], [left - x, h + y]);
    if (left) pts.push([left - x, bar + y], [-x, bar + y]);
    return pts;
  }
  const walls = ring(0, 0),
    outline = ring(end, pad);
  const projection = (w + 2 * end) * ((rect ? h : bar) + 2 * pad) + (rect ? 0 : (right - left + 2 * end) * (h - bar));
  let area = projection * sec(p);
  if (gable) area = (w + 2 * end) * ((ridge + pad) * sec(p) + (h + pad - ridge) * sec(q));
  if (dorm) area += (B - A) * (valley + pad) * (sec(10) - sec(p));
  const roof = (x, y) =>
    Math.min(
      e + m * (y + a),
      mono ? Infinity : f + n * (h + a - y),
      hip ? e + m * (x + a) : Infinity,
      hip ? e + m * (w + a - x) : Infinity,
    );
  function ceiling(x, y) {
    if (!lined || x < a || x > w - a || y < a || y > h - a || (!rect && y > bar - a && (x < left + a || x > right - a)))
      return null;
    let z = Math.min(
      knee + k * (y - a),
      mono ? Infinity : knee + l * (h - a - y),
      hip ? knee + k * (x - a) : Infinity,
      hip ? knee + k * (w - a - x) : Infinity,
    );
    if (dorm && x > A && x < B && y < h / 2) {
      if (bare && y < valley) return -1;
      if (!bare) z = Math.max(z, dc + sd * (y - a));
    }
    return Math.min(z, flat ?? Infinity);
  }

  // Every boundary of every band lies on one of these lines. Classifying an
  // open cell once is exact, including collars exactly at a threshold.
  const xs = [a, w - a, left + a, right - a],
    ys = [a, bar - a, h - a];
  if (dorm) {
    xs.push(A, B);
    ys.push(valley, h / 2);
  }
  for (const v of [1000, 2000]) {
    const d = (v - knee) / k;
    ys.push(a + d, h - a - (v - knee) / l);
    if (hip) xs.push(a + d, w - a - d);
    if (dorm) ys.push(a + (v - dc) / sd);
  }
  const X = sorted(xs),
    Y = sorted(ys),
    bands = [0, 0, 0, 0],
    probes = [],
    lines = [];
  const band = (x, y) => {
    const z = ceiling(x, y);
    return z === null ? -2 : z < 0 ? -1 : z < 1000 ? 0 : z < 2000 ? 1 : 2;
  };
  function border(b, c, p0, p1) {
    if (Math.min(b, c) < 0) return;
    for (let i = Math.min(b, c); i < Math.max(b, c); ++i) lines.push([1000 * (i + 1), p0, p1]);
  }
  for (let i = 1; i < X.length; i++)
    for (let j = 1; j < Y.length; j++) {
      const x = X[i - 1],
        y = Y[j - 1],
        u = X[i],
        v = Y[j],
        cx = mid(x, u),
        cy = mid(y, v);
      const b = band(cx, cy);
      if (b >= -1 && u - x > 1e-6 && v - y > 1e-6) probes.push([cx, cy, ceiling(cx, cy)]);
      if (b >= -1) bands[b + 1] += ((u - x) * (v - y)) / 1e6;
      if (i > 1) border(b, band(mid(X[i - 2], x), cy), [x, y], [x, v]);
      if (j > 1) border(b, band(cx, mid(Y[j - 2], y)), [x, y], [u, y]);
    }
  const win = [2000, 900],
    length = 800,
    width = 600,
    hw = width / 2,
    hy = (length * Math.cos(radians(p))) / 2;
  const z = roof(...win),
    dz = (length * Math.sin(radians(p))) / 2;
  const windowCorners = [
    [-hw, -hy],
    [hw, -hy],
    [hw, hy],
    [-hw, hy],
  ].map(([x, y]) => [win[0] + x, win[1] + y]);
  // Intersect the horizontal meeting line with the actual cross-section.
  // On a hip the west/east planes cut it back by half the roof depth.
  const stem = !rect && ridge >= bar + pad;
  const lo = Math.max(stem ? left - end : -end, hip ? h / 2 : -Infinity);
  const hi = Math.min(stem ? right + end : w + end, hip ? w - h / 2 : Infinity);
  const crest =
    mono || hi <= lo
      ? undefined
      : [
          [lo, ridge],
          [hi, ridge],
        ];
  return {
    probes,
    crest,
    ...params,
    walls,
    outline,
    area: area / 1e6,
    roof,
    ceiling,
    bands,
    lines,
    ridge,
    valley,
    A,
    B,
    de,
    dc,
    gable,
    hip,
    mono,
    dorm,
    bare,
    poly,
    lined,
    win,
    length,
    width,
    windowCorners,
    sill: z - dz,
    head: z + dz,
    sd,
  };
}

export function* cases() {
  let state = 210021;
  const int = (lo, hi) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return lo + Math.floor(((hi - lo + 1) * state) / 4294967296);
  };
  for (const shape of ["R", "L", "T"]) {
    const modes = ["monoEdges", "edges", "hip", "polyhip", "polyedges"];
    if (shape === "R") modes.push("gable", "asym", "mono", "dorm", "dormBare", "polygable");
    for (let batch = 0; batch < 6; batch++) {
      const w = int(85, 120) * 100,
        h = int(65, 85) * 100,
        t = int(8, 17) * 20;
      const bar = int(31, 48) * 100,
        left = shape === "T" ? int(14, 26) * 100 : 0,
        right = w - int(18, 33) * 100;
      const e = int(11, 14) * 100,
        knee = int(5, 9) * 100;
      const p = [45, 35, 40, 37, 42, 45][batch],
        over = int(2, 6) * 100,
        verge = int(2, 8) * 100;
      for (const mode of modes) {
        const asym = mode === "asym" || mode === "polygable",
          q = asym ? 30 : p,
          f = asym ? e + 350 : e;
        const collar = [2000, undefined, 2150, 2000, knee, undefined][batch];
        const flat = mode.startsWith("dorm") && collar === knee ? 2200 : collar;
        const slope = [2, 3].includes(batch) ? 0.7 : undefined;
        yield model({ shape, mode, w, h, bar, left, right, t, p, q, e, f, knee, over, verge, flat, slope, batch });
      }
    }
  }
}
