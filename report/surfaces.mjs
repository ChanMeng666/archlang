// Random overlapping ground surfaces: at each point the plan shows the surface written last (an opaque fill); from
// above, the mesh must show the same one. Arguments: FROM TO.
import { inPaths, random, ray, read } from "./measure.mjs";
const K = ["lawn", "patio", "paving", "gravel", "deck", "planting", "soil", "sand", "water", "driveway"];
const [from = 0, to = 199] = process.argv.slice(2).map(Number);
let plans = 0, points = 0; const bad = new Map();
for (let seed = from; seed <= to; seed++) {
  const r0 = random(seed * 7919 + 3), int = (a, b) => a + Math.floor(r0() * (b - a + 1)), n = int(2, 5), out = [], sh = [];
  const ground = [undefined, undefined, -150, -450, 200][int(0, 4)];
  for (let i = 0; i < n; i++) {
    const k = K[int(0, K.length - 1)], x = int(0, 30) * 100, y = int(0, 30) * 100, w = int(8, 30) * 100, d = int(8, 30) * 100;
    const ring = r0() < 0.3 ? [[x, y], [x + w, y + 300], [x + w - 200, y + d], [x + 100, y + d - 200]] : null;
    const st = !ring && k !== "water" && r0() < 0.25 ? " steps down right risers 3 going 300 drop 450" : "";
    out.push(`outdoor id=o${i} ${k} ${ring ? `polygon ${ring.map((p) => `(${p})`).join(" ")}` : `at (${x},${y}) size ${w}x${d}`}${st}`);
    sh.push({ id: `o${i}`, k, st: !!st, rings: [{ rule: "evenodd", rings: [ring ?? [[x, y], [x + w, y], [x + w, y + d], [x, y + d]]] }], steps: st ? [{ rule: "evenodd", rings: [[[x + w, y], [x + w + 600, y], [x + w + 600, y + d], [x + w, y + d]]] }] : null });
  }
  const src = `plan "S" {\n units mm\n ${ground === undefined ? "" : `site { ground ${ground} }`}\n wall id=s exterior thickness 200 { (-9000,0) (-3000,0) (-3000,5000) (-9000,5000) close }\n room id=a at (-9000,0) size 6000x5000\n ${out.join("\n ")}\n}\n`;
  const r = read(src);
  if (!r.levels) { console.log(seed, r.errors?.[0]?.message ?? r.refusal); continue; }
  plans++;
  if (process.argv.includes("--src")) console.log(src);
  const nodes = r.nodes.filter((q) => q.kind === "outdoor");
  for (let i = 0; i < 150; i++) {
    const p = [r0() * 6600, r0() * 6000, 0];
    let want;
    for (const s of sh) { if (s.steps && inPaths(p, s.steps)) want = `${s.id}:steps`; if (inPaths(p, s.rings)) want = s.id; }
    let got, top = -1e9;
    for (const q of nodes) { const h = ray(q.shells, 2, p).at(-1); if (h && h[1] > top) { top = h[1]; got = q.part ? `${q.id}:${q.part}` : q.id; } }
    points++;
    if (want !== got) {
      const k = (id) => { const s = sh.find((s) => s.id === id?.split(":")[0]); return id ? s.k + (id.includes(":") ? " steps" : s.st ? " with steps" : "") : "nothing"; };
      const t = `plan ${k(want)}, 3D ${k(got)}${ground === undefined ? "" : ground < 0 ? ", low ground" : ", high ground"}`;
      const e = bad.get(t) ?? { n: 0, seeds: new Set(), at: p.slice(0, 2).map(Math.round) }; e.n++; e.seeds.add(seed); bad.set(t, e);
    }
  }
}
for (const [t, e] of [...bad].sort((a, b) => b[1].n - a[1].n).slice(0, 40)) console.log(e.n, t, [...e.seeds].slice(0, 5).join(" "), e.at.join(","));
console.log(JSON.stringify({ plans, points, differing: [...bad.values()].reduce((a, e) => a + e.n, 0) }));
