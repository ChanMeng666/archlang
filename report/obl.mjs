// convex polygon and arc buildings: jamb points of every opening read from the plan SVG's wall ends (annotate) vs elevation verticals
import { core, drawView, parse } from "./lib.mjs";
const [from, to] = process.argv.slice(2).map(Number);
let plans = 0,
  ops = 0,
  bad = 0,
  ref = 0;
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
  const T = ri(160, 400, 20),
    arc = seed % 2 === 0;
  let P,
    wall,
    exp = [],
    b = "";
  const H = ri(2700, 3300, 50);
  if (!arc) {
    const n = ri(5, 7),
      R = ri(5000, 8000, 100),
      o = r() * 6;
    P = [...Array(n)].map((_, i) => {
      const a = o + (i * 2 * Math.PI) / n;
      return [Math.round(R * Math.cos(a)), Math.round(R * Math.sin(a))];
    });
    wall = P.map((p) => `(${p[0]},${p[1]})`).join(" ") + " close";
    P.forEach((p, i) => {
      const q = P[(i + 1) % n],
        L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const w = ri(700, 1600, 10),
        t = 0.5;
      const m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t],
        d = [(q[0] - p[0]) / L, (q[1] - p[1]) / L],
        nn = [d[1], -d[0]];
      const sg = nn[0] * m[0] + nn[1] * m[1] > 0 ? 1 : -1;
      const N = [nn[0] * sg, nn[1] * sg];
      const sill = ri(300, 900, 50),
        head = ri(1900, 2300, 50);
      b += ` window id=o${i} at (${m[0]},${m[1]}) width ${w} wall s sill ${sill} head ${head}\n`;
      exp.push({
        id: "o" + i,
        N,
        sill,
        head,
        j: [-1, 1].map((k) => [m[0] + (d[0] * k * w) / 2 + (N[0] * T) / 2, m[1] + (d[1] * k * w) / 2 + (N[1] * T) / 2]),
      });
    });
  } else {
    const R = ri(2500, 5000, 100),
      D = ri(3000, 6000, 100);
    wall = `(${-R},0) arc (${R},0) radius ${R} cw (${R},${D}) (${-R},${D}) close`;
    const n = ri(1, 3);
    for (let i = 0; i < n; i++) {
      const a = Math.PI + ((i + 0.5) * Math.PI) / n,
        w = ri(700, 1300, 10);
      const c = [R * Math.cos(a), R * Math.sin(a)];
      const sill = ri(300, 900, 50),
        head = ri(1900, 2300, 50);
      b += ` window id=o${i} at (${c[0].toFixed(3)},${c[1].toFixed(3)}) width ${w} wall s sill ${sill} head ${head}\n`;
      exp.push({
        id: "o" + i,
        N: [Math.cos(a), Math.sin(a)],
        sill,
        head,
        alt: [w / 2 / R, Math.asin(w / 2 / R)].map((h) =>
          [-h, h].map((k) => [(R + T / 2) * Math.cos(a + k), (R + T / 2) * Math.sin(a + k)]),
        ),
      });
    }
    P = null;
  }
  const src = `plan "P" {\n units mm\n axes { x at 0, 1000 y at 0, 1000 }\n height ${H}\n wall id=s exterior thickness ${T} { ${wall} }\n${b}}`;
  const c = core.compile(src);
  if (c.diagnostics.some((d) => d.severity === "error")) {
    ref++;
    if (ref < 3) console.log(c.diagnostics.find((d) => d.severity === "error").message, src);
    continue;
  }
  plans++;
  for (const [side, V, hor, sg] of [
    ["top", [0, -1], 1, -1],
    ["bottom", [0, 1], 1, 1],
    ["left", [-1, 0], 0, 1],
    ["right", [1, 0], 0, -1],
  ]) {
    const v = drawView(src, { kind: "elevation", side });
    if (!v.ok) {
      bad++;
      console.log(seed, v.refusal);
      continue;
    }
    const Q = parse(v.svg);
    const o = {};
    for (const c of Q.circles) o[c.t] = c.x;
    const k = Q.denom;
    const U = (c) => (hor ? o["1"] + (sg * c) / k : o["B"] + (sg * c) / k);
    const g = Q.segs.find((s) => s.layer === "ground").a[1];
    const Z = (z) => g - z / k;
    for (const e of exp) {
      if (e.N[0] * V[0] + e.N[1] * V[1] < 0.35) continue;
      ops++;
      const ok = (j, tol) =>
        j.every((p) => {
          const u = U(p[hor ? 0 : 1]);
          const ys = Q.segs
            .filter((s) => s.a[0] === s.b[0] && Math.abs(s.a[0] - u) < tol)
            .flatMap((s) => [s.a[1], s.b[1]]);
          return (
            ys.some((y) => Math.abs(y - Z(e.head)) < 0.03) && ys.some((y) => y < Z(e.sill) + 0.02 && y > Z(e.sill + 41))
          );
        });
      const good = e.alt ? e.alt.map((j) => ok(j, 3 / k + 0.002)) : [ok(e.j, 0.006)];
      if (!good.some((x) => x)) {
        bad++;
        if (bad < 7)
          console.log(
            seed,
            side,
            JSON.stringify(e),
            (e.alt ?? [e.j]).map((j) => j.map((p) => U(p[hor ? 0 : 1]).toFixed(3))),
            "got",
            [...new Set(Q.segs.filter((s) => s.a[0] === s.b[0] && s.a[1] < g - 0.1).map((s) => s.a[0]))]
              .sort((a, b) => a - b)
              .join(),
          );
      }
    }
  }
}
console.log({ plans, ops, bad, ref });
