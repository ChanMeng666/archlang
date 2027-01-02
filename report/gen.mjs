// Seeded plan models for the repair / suggest audit. A model is plain data; render() draws it in any of 8 orientations.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SIZES = {
  sofa: [2000, 900], armchair: [800, 800], loveseat: [1500, 850], bed_double: [1500, 2000], bed_single: [1000, 2000],
  wardrobe: [1200, 600], desk: [1200, 600], chair: [450, 450], coffee_table: [1000, 600], wc: [400, 700],
  basin: [500, 450], bathtub: [1700, 700], shower: [900, 900], fridge: [700, 700], sink: [800, 600],
  cooktop: [600, 600], table_round: [1000, 1000], bookshelf: [900, 300], counter: [1800, 600], nightstand: [450, 400],
  sofa_l: [2400, 1600], washer: [600, 600], tv_unit: [1600, 400], rug: [2000, 1400], island: [1600, 800],
};
const BY_USE = {
  living: ["sofa", "armchair", "coffee_table", "tv_unit", "bookshelf", "rug", "loveseat", "sofa_l"],
  bedroom: ["bed_double", "bed_single", "wardrobe", "nightstand", "desk", "chair"],
  kitchen: ["fridge", "sink", "cooktop", "counter", "island"],
  bath: ["wc", "basin", "bathtub", "shower", "washer"],
  hall: ["bookshelf", "chair"],
  office: ["desk", "chair", "bookshelf", "table_round"],
};
const ANCHORS = ["top-left", "top", "top-right", "left", "right", "bottom-left", "bottom", "bottom-right"];
const DIRV = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
const USES = ["living", "bedroom", "kitchen", "bath", "hall", "office"];

/** mode "repair": few, often misplaced pieces. mode "suggest": missing doors and windows. */
export function model(seed, mode) {
  const r = rng(seed * 7919 + (mode === "suggest" ? 104729 : 0));
  const int = (a, b, step = 1) => a + step * Math.floor(r() * (Math.floor((b - a) / step) + 1));
  const pick = (a) => a[Math.floor(r() * a.length)];
  const step = pick([50, 50, 100, 10, 1]);
  const cols = int(1, 3), rows = int(1, 2);
  const xs = [0], ys = [0];
  for (let i = 0; i < cols; i++) xs.push(xs.at(-1) + int(2000, 5000, step));
  for (let i = 0; i < rows; i++) ys.push(ys.at(-1) + int(2000, 4500, step));
  const W = xs.at(-1), H = ys.at(-1);
  const ext = pick([100, 200, 200, 300]), part = pick([100, 100, 200, ...(step < 50 ? [80, 120] : [])]);
  const m = { seed, mode, grid: pick([0, 0, 0, 50, 100]) && step >= 50 ? 50 : 0, W, H, walls: [], rooms: [], openings: [], pieces: [], strips: [], keeps: [] };
  m.walls.push({ id: "shell", cat: "exterior", t: ext, pts: [[0, 0], [W, 0], [W, H], [0, H]], close: true });
  for (let i = 1; i < cols; i++) m.walls.push({ id: `v${i}`, cat: "partition", t: part, pts: [[xs[i], 0], [xs[i], H]] });
  for (let j = 1; j < rows; j++) m.walls.push({ id: `h${j}`, cat: "partition", t: part, pts: [[0, ys[j]], [W, ys[j]]] });
  // merged room: drop a horizontal cut from one column by making one tall room (the wall then stops)
  const merge = rows === 2 && cols > 1 && r() < 0.25 ? int(0, 1) * (cols - 1) : -1;
  if (merge >= 0) m.walls.find((w) => w.id === "h1").pts = merge ? [[0, ys[1]], [xs[cols - 1], ys[1]]] : [[xs[1], ys[1]], [W, ys[1]]];
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      if (i === merge && j) continue;
      m.rooms.push({ id: `r${m.rooms.length}`, use: pick(USES), i, j, x: xs[i], y: ys[j], w: xs[i + 1] - xs[i], h: (i === merge ? H : ys[j + 1]) - ys[j] });
    }
  const anonymous = mode === "suggest" && r() < 0.2;
  if (anonymous) for (const w of m.walls) if (r() < 0.6) delete w.id;
  const used = [];
  const open = (kind, wall, axis, fixed, lo, hi, width) => {
    const t = Math.max(ext, part);
    lo += t; hi -= t;
    if (hi - lo < width) return;
    const p = lo + width / 2 + Math.round((r() * (hi - lo - width)) / step) * step;
    if (p + width / 2 > hi || used.some((u) => u.axis === axis && u.fixed === fixed && Math.abs(u.p - p) < (u.width + width) / 2 + 100)) return;
    used.push({ axis, fixed, p, width });
    m.openings.push({ kind, at: axis === "h" ? [p, fixed] : [fixed, p], width, cat: wall, hinge: pick(["left", "right"]), swing: pick(["in", "out"]), type: kind === "door" && r() < 0.1 ? "sliding" : "" });
  };
  const sg = mode === "suggest";
  // entrance
  if (r() < (sg ? 0.7 : 0.95)) { const q = pick(m.rooms); if (q.y === 0) open("door", "exterior", "h", 0, q.x, q.x + q.w, pick([900, 1000])); else open("door", "exterior", "h", H, q.x, q.x + q.w, 900); }
  const pairs = [];
  for (const a of m.rooms) for (const b of m.rooms) {
    if (a.x + a.w === b.x) { const lo = Math.max(a.y, b.y), hi = Math.min(a.y + a.h, b.y + b.h); if (hi > lo) pairs.push(["v", b.x, lo, hi]); }
    if (a.y + a.h === b.y) { const lo = Math.max(a.x, b.x), hi = Math.min(a.x + a.w, b.x + b.w); if (hi > lo) pairs.push(["h", b.y, lo, hi]); }
  }
  for (const [ax, f, lo, hi] of pairs) if (r() < (sg ? 0.45 : 0.85)) open(r() < 0.1 ? "opening" : "door", "partition", ax, f, lo, hi, pick([800, 900, 900]));
  for (const q of m.rooms) if (r() < (sg ? 0.35 : 0.6)) {
    const sides = [];
    if (q.y === 0) sides.push(["h", 0, q.x, q.x + q.w]);
    if (q.y + q.h === H) sides.push(["h", H, q.x, q.x + q.w]);
    if (q.x === 0) sides.push(["v", 0, q.y, q.y + q.h]);
    if (q.x + q.w === W) sides.push(["v", W, q.y, q.y + q.h]);
    const s = pick(sides);
    open("window", "exterior", ...s, pick([900, 1200]));
  }
  // pieces
  const n = sg ? int(0, 3) : int(1, 5);
  for (let k = 0; k < n; k++) {
    const q = pick(m.rooms), cat = pick(BY_USE[q.use]);
    let [w, h] = SIZES[cat], rot = pick([0, 90, 180, 270, 0]);
    if (rot % 180) [w, h] = [h, w];
    const jitter = () => int(-300, 300, step);
    let x = q.x + Math.round((r() * Math.max(0, q.w - w)) / step) * step, y = q.y + Math.round((r() * Math.max(0, q.h - h)) / step) * step;
    const style = r();
    if (style < 0.35) { // near a wall
      const e = int(0, 3);
      const o = pick([0, ext / 2, part / 2, 40, 150, -100, 300]);
      if (e === 0) y = q.y + o; else if (e === 1) y = q.y + q.h - h - o; else if (e === 2) x = q.x + o; else x = q.x + q.w - w - o;
    } else if (style < 0.45) { x += jitter(); y += jitter(); }
    const how = r();
    const form = !sg && how < 0.12 ? { anchor: pick(ANCHORS), inset: pick([0, 0, 50, 100, 300]), flush: r() < 0.5 } : !sg && how < 0.18 ? { against: int(0, 3), offset: int(0, 1500, 50) } : undefined;
    m.pieces.push({ form, id: `f${k}`, cat, x, y, w, h, rot: cat === "table_round" || cat === "rug" ? 0 : rot, room: r() < 0.25 ? q.id : undefined });
  }
  if (r() < 0.12 && !sg) { const q = pick(m.rooms); m.strips.push({ kind: "column", x: q.x + int(300, q.w - 600, step), y: q.y + int(300, q.h - 600, step), w: 300, h: 300 }); }
  if (sg && r() < 0.15) m.strips.push({ kind: "outdoor water", x: 0, y: -1500, w: Math.round(W * r() / 10) * 10 + 200, h: 1500 });
  if (!sg && m.pieces.length > 1 && r() < 0.25) {
    const q = pick(m.rooms), a = pick(m.pieces);
    m.keeps.push({ id: a.id, room: q.id, axis: pick(["x", "y"]) });
  }
  return m;
}

/** op 0..7: bit 2 mirrors x first, low two bits are quarter turns. Points stay non-negative by translation. */
export function render(m, op = 0) {
  const mir = op >= 4, q = op % 4;
  const raw = ([x, y]) => { if (mir) x = -x; for (let i = 0; i < q; i++) [x, y] = [-y, x]; return [x, y]; };
  const cs = [raw([0, 0]), raw([m.W, m.H])];
  const tx = -Math.min(cs[0][0], cs[1][0]), ty = -Math.min(cs[0][1], cs[1][1]);
  const pt = (p) => { const [x, y] = raw(p); return [x + tx, y + ty]; };
  const P = (p) => { const [x, y] = pt(p); return `(${+x.toFixed(3)},${+y.toFixed(3)})`; };
  const box = (b) => { const a = pt([b.x, b.y]), c = pt([b.x + b.w, b.y + b.h]); return [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.abs(a[0] - c[0]), Math.abs(a[1] - c[1])].map((v) => +v.toFixed(3)); };
  const rot = (d) => (((mir ? 360 - d : d) + 90 * q) % 360);
  const L = ['plan "P" {', "  units mm"];
  if (m.grid) L.push(`  grid ${m.grid}`);
  for (const w of m.walls) L.push(`  wall ${w.id ? `id=${w.id} ` : ""}${w.cat} thickness ${w.t} { ${w.pts.map(P).join(" ")}${w.close ? " close" : ""} }`);
  for (const r of m.rooms) { const [x, y, w, h] = box(r); L.push(`  room id=${r.id} at (${x},${y}) size ${w}x${h} uses ${r.use === "hall" ? "circulation" : r.use}`); }
  for (const o of m.openings) {
    let t = `  ${o.kind} at ${P(o.at)} width ${o.width} wall ${o.cat}`;
    if (o.kind === "door") t += o.type ? ` ${o.type}` : ` hinge ${o.hinge} swing ${mir ? (o.swing === "in" ? "out" : "in") : o.swing}`;
    L.push(t);
  }
  for (const s of m.strips) { const [x, y, w, h] = box(s); L.push(s.kind === "column" ? `  column at (${x},${y}) size ${w}x${h}` : `  ${s.kind} at (${x},${y}) size ${w}x${h}`); }
  const word = (a) => {
    let x = 0, y = 0;
    for (const k of a.split("-")) { x += DIRV[k][0]; y += DIRV[k][1]; }
    [x, y] = raw([x, y]);
    return [y < 0 ? "top" : y > 0 ? "bottom" : "", x < 0 ? "left" : x > 0 ? "right" : ""].filter(Boolean).join("-");
  };
  for (const f of m.pieces) {
    const [x, y, w, h] = box(f), d = rot(f.rot);
    const head = `  furniture ${f.cat} id=${f.id}`;
    const [sw, sh] = SIZES[f.cat];
    if (f.form?.anchor) L.push(`${head} in ${f.room ?? m.rooms[0].id} anchor ${word(f.form.anchor)}${f.form.flush ? " flush" : ""} inset ${f.form.inset} size ${(DIRV[f.form.anchor] ? q % 2 === (f.form.anchor === "left" || f.form.anchor === "right" ? 0 : 1) : q % 2) ? `${sh}x${sw}` : `${sw}x${sh}`}`);
    else if (f.form) L.push(`${head} against wall shell segment ${f.form.against} offset ${f.form.offset} size ${sw}x${sh} in ${f.room ?? m.rooms[0].id}`);
    else L.push(`${head} at (${x},${y}) size ${w}x${h}${d ? ` rotate ${d}` : ""}${f.room ? ` in ${f.room}` : ""}`);
  }
  for (const k of m.keeps) {
    const f = m.pieces.find((p) => p.id === k.id), q = m.rooms.find((p) => p.id === k.room);
    if (f.form) continue;
    const [fx, fy, fw, fh] = box(f), [qx, qy] = box(q);
    const ax = q4(op) ? (k.axis === "x" ? "y" : "x") : k.axis;
    const mm = ax === "x" ? fx + fw / 2 - qx : fy + fh / 2 - qy;
    L.push(`  keep offset ${f.id} from ${q.id}.${ax === "x" ? "left" : "top"} ${mm} hard`);
  }
  L.push("}", "");
  return { src: L.join("\n"), pt, box, rot };
}
const q4 = (op) => op % 2 === 1;
