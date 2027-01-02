// hips and dormers: roof plan levels against independently computed heights and against each elevation's Top
import { core, drawView, parse } from "./lib.mjs";
const [from, to] = process.argv.slice(2).map(Number);
let n = 0,
  bad = 0,
  ref = 0,
  omit = 0;
const fig = (z) => {
  const m = Math.round(Math.abs(z));
  return (m ? (z > 0 ? "+" : "-") : "±") + (m / 1000).toFixed(3);
};
const tan = (d) => Math.tan((d * Math.PI) / 180);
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
  const W = ri(7000, 12000, 50),
    D = ri(5000, W - 500, 50),
    T = ri(200, 360, 20),
    H = ri(2500, 3000, 50),
    E = ri(800, 1500, 50),
    p = ri(30, 45),
    ov = ri(200, 500, 50),
    hip = seed % 2;
  let roof,
    exp = [],
    dz;
  if (hip) {
    roof = `roof overhang ${ov} edges eave eave eave eave pitch ${p} eaves ${E}`;
    exp = [E + ((D + T) / 2) * tan(p), E, E, E, E];
  } else {
    const x0 = ri(1500, 2500, 50),
      x1 = x0 + ri(1500, 3000, 50);
    const de = E + ri(900, 1300, 50),
      dp = ri(5, Math.min(15, p - 15));
    const side = r() < 0.5 ? "up" : "down";
    const reach = (de - E) / (tan(p) - tan(dp));
    if (reach > (D + T) / 2 - 300) {
      continue;
    }
    roof = `roof overhang ${ov} ridge x pitch ${p} eaves ${E} dormer ${side} ${x0} ${x1} eaves ${de} pitch ${dp}`;
    exp = [E + ((D + T) / 2) * tan(p), E, E, de];
    dz = de + reach * tan(dp);
  }
  const gr = ri(-300, 0, 50);
  const src = `plan "P" {\n units mm\n site { ground ${gr} }\n height ${H}\n wall id=s exterior thickness ${T} { (0,0) (${W},0) (${W},${D}) (0,${D}) close }\n room id=r at (0,0) size ${W}x${D} label "R"\n ${roof}\n}`;
  const c = core.compile(src);
  if (c.diagnostics.some((d) => d.severity === "error")) {
    ref++;
    if (ref < 2) console.log(c.diagnostics.find((d) => d.severity === "error").message);
    continue;
  }
  const rp = drawView(src, { kind: "roof-plan" });
  if (!rp.ok) {
    ref++;
    if (ref < 3) console.log(rp.refusal.message);
    continue;
  }
  n++;
  const got = [...rp.svg.matchAll(/>([+±-]\d+\.\d{3})</g)].map((x) => x[1]).sort(),
    want = exp.map(fig).sort();
  if (got.join() !== want.join()) {
    if (/Labels omitted/.test(rp.svg)) omit++;
    else {
      bad++;
      if (bad < 5) console.log(seed, "roof plan", got, want, src);
    }
  }
  for (const side of ["top", "right"]) {
    const v = drawView(src, { kind: "elevation", side });
    const top = /([+±-]\d+\.\d{3})\s+顶/.exec(v.svg)?.[1];
    if (top !== fig(exp[0])) {
      bad++;
      if (bad < 5) console.log(seed, side, top, fig(exp[0]));
    }
    if (dz && side === "right") {
      const P = parse(v.svg);
      const g = P.segs.find((q) => q.layer === "ground").a[1];
      const y = g - (dz - gr) / P.denom;
      if (!P.segs.some((q) => Math.abs(q.a[1] - y) < 0.03 || Math.abs(q.b[1] - y) < 0.03)) {
        bad++;
        if (bad < 5) console.log(seed, "valley", dz);
      }
    }
  }
}
console.log({ n, bad, ref, omit });
