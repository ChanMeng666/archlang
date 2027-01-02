import { core, drawView, parse } from "./lib.mjs";
const [from, to] = process.argv.slice(2).map(Number);
let plans = 0,
  ops = 0,
  bad = 0,
  ref = 0,
  sec = 0;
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
  const W = ri(6000, 12000, 50),
    D = ri(5000, 10000, 50),
    T = ri(150, 400, 10),
    N = ri(1, 3);
  const turn = pick([0, 90, 180, 270]),
    mir = pick([0, 1]),
    north = pick(["up", "right", "down", "left"]),
    dl = ri(1, N),
    gr = pick([0, 0, -150, -300]);
  const H = [...Array(N)].map(() => ri(2600, 3600, 50));
  const px = ri(-3000, 3000, 50),
    py = ri(-3000, 3000, 50);
  // placed comp transform: compute via core resolve instead: expected by describe? own formula
  const exp = [];
  let body = "";
  let z = 0;
  const el = [];
  for (let i = 0; i < N; i++) {
    el.push(z);
    z += H[i];
  }
  const zero = el[dl - 1];
  for (let i = 0; i < N; i++) {
    let b = `wall id=s exterior thickness ${T} { (0,0) (${W},0) (${W},${D}) (0,${D}) close }\n room id=rr at (0,0) size ${W}x${D} label "R"\n`;
    for (const [f, L] of [
      ["t", W],
      ["r", D],
      ["b", W],
      ["l", D],
    ]) {
      const n = ri(0, 2);
      for (let k = 0; k < n; k++) {
        const half = L / n;
        const w = ri(600, Math.min(1800, half - 1000), 10);
        const c = Math.round(half * k + half / 2) + ri(-100, 100, 10);
        const door = r() < 0.3 && i === 0;
        const sill = door ? 0 : ri(300, 1000, 50),
          head = ri(1900, 2400, 50);
        const pt = f === "t" ? [c, 0] : f === "b" ? [c, D] : f === "l" ? [0, c] : [W, c];
        b += ` ${door ? "door" : "window"} id=o${f}${k} at (${pt}) width ${w} wall s ${door ? "" : "sill " + sill + " "}head ${head}\n`;
        exp.push({ lev: i, f, id: `o${f}${k}`, pt, w, z0: el[i] + sill, z1: el[i] + head });
      }
    }
    const comp = turn || mir;
    body +=
      ` level ${i + 1} "S${i + 1}" height ${H[i]} {\n` +
      (comp
        ? ` place c${i}() as k at (${px},${py})${turn ? " rotate " + turn : ""}${mir ? " mirror x" : ""}\n}`
        : b + "}") +
      "\n";
    if (comp) body = `component c${i}() {\n${b}}\n` + body;
  }
  const comp = turn || mir;
  const src0 = (ax) =>
    `plan "P" {\n units mm\n north ${north}\n datum level ${dl}\n${gr ? ` site { ground ${gr} }\n` : ""}${ax}\n${body}\n}`;
  const res = core.compile(src0(""));
  if (res.diagnostics.some((d) => d.severity === "error")) {
    ref++;
    if (ref < 3) console.log(seed, "REF", res.diagnostics.find((d) => d.severity === "error").message, src0(""));
    continue;
  }
  const d = core.describe(src0(""));
  // own transform: derive bbox from wall via describe rooms bbox
  const lv = d.levels ?? [d];
  const R = lv[0].rooms[0];
  const bb = R.bounds ?? R.bbox ?? R;
  if (!bb || (bb.x === undefined && !Array.isArray(bb))) {
    console.log(Object.keys(R), JSON.stringify(R));
    process.exit();
  }
  const X = bb.x,
    Y = bb.y,
    BW = bb.w ?? bb.width,
    BD = bb.h ?? bb.height;
  const src = src0(` axes { x at ${X}, ${X + BW} y at ${Y}, ${Y + BD} }`);
  // position of opening from own formula: local -> mirror x -> rotate about the local origin, then corner normalised to bbox
  const tf = ([x, y]) => {
    if (mir) x = W - x;
    let p = [x, y],
      w = W,
      h = D;
    for (let t = 0; t < turn; t += 90) {
      p = [h - p[1], p[0]];
      [w, h] = [h, w];
    }
    return [p[0] + X, p[1] + Y];
  };
  const faceOf = (p) =>
    Math.abs(p[1] - Y) < 0.01
      ? "top"
      : Math.abs(p[1] - Y - BD) < 0.01
        ? "bottom"
        : Math.abs(p[0] - X) < 0.01
          ? "left"
          : "right";
  plans++;
  const q = ["up", "right", "down", "left"].indexOf(north);
  const sides = ["top", "right", "bottom", "left"],
    cp = ["north", "east", "south", "west"];

  const look = { up: "top", down: "bottom", left: "left", right: "right" };
  for (const lk of ["up", "down", "left", "right"]) {
    const hor = lk === "up" || lk === "down";
    const L = hor ? BD : BW,
      O = hor ? Y : X;
    const at = O + ri(T + 50, L - T - 50);
    const word = cp[(sides.indexOf(look[lk]) + 4 - q) % 4];
    const mk = hor
      ? `section A (${X - 900},${at})->(${X + BW + 900},${at}) look ${word}`
      : `section A (${at},${Y - 900})->(${at},${Y + BD + 900}) look ${word}`;
    const v = drawView(src.replace(/^ datum/m, " " + mk + "\n datum"), { kind: "section" });
    if (!v.ok) {
      console.log(seed, lk, v.refusal);
      bad++;
      continue;
    }
    const P = parse(v.svg);
    const sg = lk === "up" || lk === "right" ? 1 : -1;
    const want = hor ? { 1: X, 2: X + BW } : { A: Y + BD, B: Y };
    const o = {};
    for (const c of P.circles) o[c.t] = c.x;
    const nm = Object.keys(want);
    const k = P.denom;
    const U = (c) => o[nm[0]] + (sg * (c - want[nm[0]])) / k;
    if (Math.abs(U(want[nm[1]]) - o[nm[1]]) > 0.01) {
      console.log(seed, lk, "axis map");
      bad++;
      continue;
    }
    const g = P.segs.find((s) => s.layer === "ground").a[1];
    const yz = (z) => g - (z - (zero + gr)) / k;
    const poche = [
      ...(/class="poche" d="([^"]*)"/.exec(v.svg)?.[1] ?? "").matchAll(
        /M([-\d.]+) ([-\d.]+)H([-\d.]+)V([-\d.]+)H[-\d.]+Z/g,
      ),
    ].map((m) => m.slice(1).map(Number));
    const solid = (u, z) =>
      poche.some(
        ([x0, y0, x1, y1]) =>
          u >= Math.min(x0, x1) - 1e-6 &&
          u <= Math.max(x0, x1) + 1e-6 &&
          yz(z) >= Math.min(y0, y1) - 1e-6 &&
          yz(z) <= Math.max(y0, y1) + 1e-6,
      );
    const far = look[lk];
    for (const e of exp) {
      const p = tf(e.pt),
        f = faceOf(p);
      const c = f === "top" || f === "bottom" ? p[0] : p[1];
      if (f === far) {
        ops++;
        for (const j of [-1, 1]) {
          const u = U(c + (j * e.w) / 2);
          const ys = P.segs
            .filter((s) => s.a[0] === s.b[0] && Math.abs(s.a[0] - u) < 0.006)
            .flatMap((s) => [s.a[1], s.b[1]]);
          if (
            !ys.some((y) => y < yz(e.z0) + 0.011 && y > yz(e.z0 + 41)) ||
            !ys.some((y) => Math.abs(y - yz(e.z1)) < 0.011)
          ) {
            bad++;
            if (bad < 9)
              console.log(
                "SEEN",
                seed,
                lk,
                JSON.stringify(e),
                u.toFixed(3),
                yz(e.z0).toFixed(3),
                yz(e.z1).toFixed(3),
                ys.join(),
                "at",
                at,
              );
          }
        }
      } else if ((f === "left" || f === "right") === hor && Math.abs(c - at) < e.w / 2 - 60) {
        ops++;
        const wu = f === "left" ? U(X) : f === "right" ? U(X + BW) : f === "top" ? U(Y) : U(Y + BD);
        const mid = (e.z0 + e.z1) / 2;
        if (
          solid(wu, mid) ||
          solid(wu, e.z1 - 5) ||
          solid(wu, e.z0 + 45) ||
          !solid(wu, e.z1 + 30) ||
          !solid(wu, e.z0 - 5)
        ) {
          bad++;
          if (bad < 9)
            console.log(
              "CUT",
              seed,
              lk,
              JSON.stringify(e),
              solid(wu, mid),
              solid(wu, e.z1 - 5),
              solid(wu, e.z0 + 45),
              solid(wu, e.z1 + 30),
              solid(wu, e.z0 - 5),
            );
        }
      }
    }
  }
}
console.log({ plans, ops, bad, ref });
