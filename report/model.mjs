// A separate constructive model. No ArchLang imports, resolved data, mesh or test helpers.
const range = (a, b) => [Math.min(a, b), Math.max(a, b)];
export function solids(h) {
  const { W, D, X, Y, x, levels } = h,
    boxes = [];
  // Lower class wins in a cut. In projection only depth matters.
  function box(a, b, l, r, z, t, cls = 0, id = null) {
    if (z < t) boxes.push({ xy: [range(a, b), range(l, r)], z, t, cls, id });
  }
  for (const [k, { z, H, openings }] of levels.entries()) {
    // Wall intervals in local coordinates, v positive towards the room.
    for (let j = 0; j < 4; j++) {
      const length = j % 2 ? D : W;
      function part(a, b, l, r, s, t, id) {
        const f = (u, v) =>
          [
            [u, v],
            [W - v, u],
            [u, D - v],
            [v, u],
          ][j];
        const [m, n] = f(a, l),
          [p, q] = f(b, r);
        box(m, p, n, q, z + s, z + t, id ? 1 : 0, id);
      }
      let edge = -100;
      for (const o of openings.filter((o) => o.side === j).sort((a, b) => a.c - b.c)) {
        const { c, w, sill: s, head: t, id } = o,
          a = c - w / 2,
          b = c + w / 2;
        part(edge, a, -100, 100, 0, H);
        part(a, b, -100, 100, 0, s);
        part(a, b, -100, 100, t, H);
        edge = b;
        const trim = (p, q, l, r, u, v) => part(p, q, l, r, u, v, id);
        const frame = (d, l, r, bottom) => {
          trim(a, a + d, l, r, bottom, t);
          trim(b - d, b, l, r, bottom, t);
          trim(a + d, b - d, l, r, t - d, t);
        };
        if (o.type === "door") {
          trim(a, b, -20, 20, 0, t);
          for (const [l, r] of [
            [-100, -20],
            [20, 100],
          ])
            frame(20, l, r, 0);
          for (const [l, r] of [
            [-120, -100],
            [100, 120],
          ]) {
            trim(a - 70, a, l, r, 0, t);
            trim(b, b + 70, l, r, 0, t);
            trim(a - 70, b + 70, l, r, t, t + 70);
          }
        } else {
          frame(40, -30, 30, s);
          trim(a + 40, b - 40, -30, 30, s, s + 40);
          trim(a + 40, b - 40, -8, 8, s + 40, t - 40);
          frame(15, 30, 100, s + 20);
          trim(a, b, -140, -30, s, s + 30);
          trim(a, b, 30, 120, s, s + 20);
          for (const [p, q] of [
            [a - 40, a],
            [b, b + 40],
          ])
            trim(p, q, -140, -100, s, s + 30);
          for (const [p, q] of [
            [a - 20, a],
            [b, b + 20],
          ])
            trim(p, q, 100, 120, s, s + 20);
        }
      }
      part(edge, length + 100, -100, 100, 0, H);
    }
    box(250, W - 250, Y(-1600), Y(-100), z - 50, z, 2);
    if (k !== 1) box(-100, W + 100, -100, D + 100, z - 200, z);
    else {
      const [a, b] = range(X(x), X(x + 1000)),
        [l, r] = range(Y(600), Y(4520));
      box(-100, a, -100, D + 100, z - 200, z);
      box(b, W + 100, -100, D + 100, z - 200, z);
      box(a, b, -100, l, z - 200, z);
      box(a, b, r, D + 100, z - 200, z);
    }
  }
  const panel = h.fence === "panel",
    n = Math.round((W - 2500) / 1800);
  const y = Y(-2000),
    d = panel ? 20 : 30,
    height = panel ? 1800 : 1100;
  box(X(550), X(W - 1950), y - d, y + d, panel ? 0 : 1040, height, 2);
  for (let i = 0; i <= n; i++) {
    const u = X(550 + ((W - 2500) * i) / n);
    box(u - 50, u + 50, y - 50, y + 50, 0, height, 2);
  }
  return boxes;
}

// Slice all parts at z. A straight flight rises in 15 equal risers over 14 treads.
// The cut through its underside at this height bounds the occupied run.
export function slice(h, v, boxes, z) {
  const { sign, normal, at } = v;
  const out = [];
  function add(b) {
    const [a, c] = b.xy[1 - normal],
      [l, r] = b.xy[normal];
    const near = sign === 1 ? l : -r,
      far = sign === 1 ? r : -l;
    const plane = at === undefined ? -Infinity : sign * at;
    if (far < plane) return;
    const cut = near < plane;
    out.push({ a, c, cut, cls: b.cls, id: b.id, depth: cut ? -Infinity : near });
  }
  for (const b of boxes) if (b.z < z && z < b.t) add(b);
  const rise = h.levels[0].H / 15;
  if (z > 0 && z < 14 * rise) {
    const start = Math.floor(z / rise) * 280;
    const end = Math.min(3920, (280 * (z + 150)) / rise);
    const { X, Y, x } = h;
    add({ xy: [range(X(x), X(x + 1000)), range(Y(4520 - end), Y(4520 - start))], cls: 0, id: "stairs" });
  }
  return out;
}

export function roof(h, v) {
  const [kind, side] = h.shape.split(" "),
    tangent = Math.tan((h.pitch * Math.PI) / 180);
  const axis = kind === "ridge" ? (side === "x" ? 1 : 0) : ["up", "down"].includes(side) ? 1 : 0;
  const size = axis ? h.D : h.W;
  const base = h.levels.at(-1).z + h.eaves;
  const f = (q) => {
    const d = axis ? h.Y(q) : h.X(q);
    return (
      base +
      tangent *
        (kind === "ridge"
          ? Math.min(d + 100, size + 100 - d)
          : ["up", "left"].includes(side)
            ? size + 100 - d
            : d + 100)
    );
  };
  const [lo, hi] = [-400, v.span + 400];
  const [from, to] = v.at === undefined ? [-400, v.size + 400] : v.sign > 0 ? [v.at, v.size + 400] : [-400, v.at];
  const possible = [from, to, v.size / 2].filter((p) => from <= p && p <= to);
  const top = axis === v.normal ? () => Math.max(...possible.map(f)) : f;
  const cut = v.at === undefined ? null : axis === v.normal ? () => f(v.at) : f;
  return { lo, hi, top, cut, peak: Math.max(top(lo), top(hi), top(v.span / 2)) };
}
