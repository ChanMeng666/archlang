import { core, drawView, parse } from "./lib.mjs";
const [from, to] = process.argv.slice(2).map(Number);
let plans = 0,
  bad = 0,
  ref = 0,
  rw = 0;
const say = (...a) => {
  bad++;
  if (bad < 14) console.log(...a);
};
const tan = (d) => Math.tan((d * Math.PI) / 180);
const fig = (mm) => {
  const r = Math.round(Math.abs(mm));
  return (r === 0 ? "±" : mm > 0 ? "+" : "-") + (r / 1000).toFixed(3);
};
for (let seed = from; seed < to; seed++) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const r = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 2 ** 32;
  };
  const ri = (a, b, k = 1) => a + Math.floor(r() * ((b - a) / k + 1)) * k;
  const pick = (a) => a[Math.floor(r() * a.length)];
  const W = ri(6000, 11000, 50),
    D = ri(6000, 11000, 50),
    T = ri(200, 400, 10),
    N = ri(1, 2),
    H0 = ri(2600, 3200, 50),
    H = ri(2500, 3000, 50),
    ov = ri(200, 700, 50),
    ax = pick(["x", "y"]),
    p1 = ri(15, 45),
    p2 = r() < 0.5 ? p1 : ri(15, 45),
    E = ri(1200, 2900, 10),
    E2 = r() < 0.5 ? E : ri(1200, 2900, 10),
    vg = r() < 0.5 ? ov : ri(200, 700, 50);
  const dl = ri(1, N),
    north = pick(["up", "right", "down", "left"]),
    gr = pick([0, -200]);
  const el = N === 2 ? [0, H0] : [0],
    zero = el[dl - 1],
    base = el[N - 1];
  const span = (ax === "x" ? D : W) + T;
  const t1 = tan(p1),
    t2 = tan(p2);
  // side1 (up/left) eaves E pitch p1 at face 0; side2 (down/right) E2,p2 at face span
  const u = (E2 + span * t2 - E) / (t1 + t2);
  if (u < 600 || u > span - 600) continue;
  const zr = E + u * t1;
  const sides = ax === "x" ? ["up", "down"] : ["left", "right"];
  const diff =
    p2 !== p1 || E2 !== E ? ` ${sides[1]}${p2 !== p1 ? " pitch " + p2 : ""}${E2 !== E ? " eaves " + E2 : ""}` : "";
  const L = ax === "x" ? W : D;
  let win = "",
    wn = null;
  // roof window on side1
  {
    const len = ri(600, 1200, 10),
      w = ri(500, 1000, 10),
      c = ri(1200, L - 1200, 10),
      half = (len / 2) * Math.cos((p1 * Math.PI) / 180);
    const a = half + T + 100,
      b = u - half - 200;
    if (b > a) {
      const d = Math.round(a + (b - a) * r());
      const perp = d - T / 2;
      win = `roof_window id=rw at (${ax === "x" ? [c, perp] : [perp, c]}) width ${w} length ${len}`;
      const zc = E + d * t1,
        dz = (len / 2) * Math.sin((p1 * Math.PI) / 180);
      wn = { c, w, perp, half, z0: base + zc - dz, z1: base + zc + dz };
    }
  }
  const box = `wall id=s exterior thickness ${T} { (0,0) (${W},0) (${W},${D}) (0,${D}) close }\n room id=rr at (0,0) size ${W}x${D} label "R"\n`;
  const at = ri(T + 300, L - T - 300, 10); // section across the ridge
  const lw = ax === "x" ? pick(["left", "right"]) : pick(["up", "down"]);
  const q = ["up", "right", "down", "left"].indexOf(north),
    sh = ["up", "right", "down", "left"],
    cp = ["north", "east", "south", "west"];
  const word = cp[(sh.indexOf(lw) + 4 - q) % 4];
  const mk =
    ax === "x"
      ? `section A (${at},-900)->(${at},${D + 900}) look ${word}`
      : `section A (-900,${at})->(${W + 900},${at}) look ${word}`;
  const src =
    `plan "P" {\n units mm\n north ${north}\n ${mk}\n axes { x at 0, ${W} y at 0, ${D} }\n ${N === 2 ? "datum level " + dl : ""}\n site { ground ${gr} }\n` +
    (N === 2 ? ` level 1 height ${H0} {\n${box}}\n` : "") +
    (N === 2 ? " level 2" : " level 1") +
    ` height ${H} {\n${box} roof overhang ${ov}${vg !== ov ? " verge " + vg : ""} ridge ${ax} pitch ${p1} eaves ${E}${diff}\n ${win}\n}\n}`;
  const c = core.compile(src);
  const er = c.diagnostics.find((d) => d.severity === "error");
  if (er) {
    ref++;
    if (ref < 4) console.log("REF", er.message, src);
    continue;
  }
  plans++;
  const want = fig(base + zr - zero);
  const rp = drawView(src, { kind: "roof-plan" });
  if (!rp.ok) {
    say(seed, "rp", rp.refusal.message);
    continue;
  }
  const R = parse(rp.svg);
  if (!R.texts.some((t) => t.t === want)) say(seed, "ROOFPLAN ridge", want, R.texts.map((t) => t.t).slice(0, 9));
  for (const [e, p] of [
    [E, p1],
    [E2, p2],
  ]) {
    if (!R.texts.some((t) => t.t === fig(base + e - zero)))
      say(seed, "RP eaves", fig(base + e - zero), R.texts.map((t) => t.t).slice(0, 9));
    if (!R.texts.some((t) => t.t === p + "°")) say(seed, "RP pitch", p, R.texts.map((t) => t.t).slice(0, 9));
  }
  const proj = R.segs.filter((s) => !/axes|north/.test(s.cls ?? "") && s.layer !== "annotation");
  const x0 = Math.min(...proj.flatMap((s) => [s.a[0], s.b[0]])),
    y0 = Math.min(...proj.flatMap((s) => [s.a[1], s.b[1]])),
    x1 = Math.max(...proj.flatMap((s) => [s.a[0], s.b[0]])),
    y1 = Math.max(...proj.flatMap((s) => [s.a[1], s.b[1]]));
  const ox = ax === "x" ? vg : ov,
    oy = ax === "x" ? ov : vg;
  if (
    Math.abs((x1 - x0) * R.denom - (W + T + 2 * ox)) > (2 * R.denom) / 1000 + 0.1 ||
    Math.abs((y1 - y0) * R.denom - (D + T + 2 * oy)) > 0.1 + (2 * R.denom) / 1000
  )
    say(seed, "RP size", (x1 - x0) * R.denom, W + T + 2 * ox, (y1 - y0) * R.denom, D + T + 2 * oy);
  const X = (c) => x0 + (c + T / 2 + ox) / R.denom,
    Y = (c) => y0 + (c + T / 2 + oy) / R.denom;
  const has = (P, a, b, tol = 0.004) =>
    P.segs.some((s) => {
      const f = (p, q) => Math.abs(p[0] - q[0]) < tol && Math.abs(p[1] - q[1]) < tol;
      return (f(s.a, a) && f(s.b, b)) || (f(s.a, b) && f(s.b, a));
    });
  {
    const v = u - T / 2;
    const ok =
      ax === "x"
        ? has(R, [X(-T / 2 - ox), Y(v)], [X(W + T / 2 + ox), Y(v)])
        : has(R, [X(v), Y(-T / 2 - oy)], [X(v), Y(D + T / 2 + oy)]);
    if (!ok) say(seed, "RP ridge pos", v, src);
  }
  if (wn) {
    rw++;
    const [a, b, c, d] =
      ax === "x"
        ? [wn.c - wn.w / 2, wn.perp - wn.half, wn.c + wn.w / 2, wn.perp + wn.half]
        : [wn.perp - wn.half, wn.c - wn.w / 2, wn.perp + wn.half, wn.c + wn.w / 2];
    if (!has(R, [X(a), Y(b)], [X(c), Y(b)]) || !has(R, [X(a), Y(b)], [X(a), Y(d)])) say(seed, "RP roof window");
  }
  for (const ask of [
    { kind: "section" },
    ...["top", "right", "bottom", "left"].map((side) => ({ kind: "elevation", side })),
  ]) {
    const v = drawView(src, ask);
    if (!v.ok) {
      say(seed, ask, v.refusal.message);
      continue;
    }
    const P = parse(v.svg);
    const top = P.texts.find((t) => /Top|Highest/.test(t.t))?.t;
    if (!top?.startsWith(want + " ")) say(seed, JSON.stringify(ask), "TOP", top, want);
    if (wn && ask.side === (sides[0] === "up" ? "top" : "left")) {
      const sg = sides[0] === "up" ? -1 : 1;
      const o = {};
      for (const c of P.circles) o[c.t] = c.x;
      const [n0, c0] = ax === "x" ? ["1", 0] : ["B", 0];
      const k = P.denom;
      const U = (c) => o[n0] + (sg * (c - c0)) / k;
      const g = P.segs.find((s) => s.layer === "ground").a[1];
      const Z = (z) => g - (z - (zero + gr)) / k;
      const mids = [wn.c - wn.w / 2, wn.c + wn.w / 2];
      for (const m of mids) {
        const ys = P.segs
          .filter((s) => s.a[0] === s.b[0] && Math.abs(s.a[0] - U(m)) < 0.006)
          .flatMap((s) => [s.a[1], s.b[1]]);
        if (!ys.some((y) => Math.abs(y - Z(wn.z0)) < 0.012) || !ys.some((y) => Math.abs(y - Z(wn.z1)) < 0.012))
          say(seed, "EL roofwin", U(m), Z(wn.z0), Z(wn.z1), ys);
      }
    }
  }
  const d = core.describe(src);
  const w = JSON.stringify(d).match(/"roof_windows":\[(.*?)\]/);
  if (wn) {
    const o = /"sill":([\d.]+),"head":([\d.]+)/.exec(w?.[1] ?? "");
    if (!o || Math.abs(+o[1] + base - wn.z0) > 0.6 || Math.abs(+o[2] + base - wn.z1) > 0.6)
      say(seed, "DESC", w?.[1], wn.z0 - base, wn.z1 - base);
  }
}
console.log({ plans, ref, rw, bad });
