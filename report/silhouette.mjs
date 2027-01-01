// Every furniture category at six sizes: the area of the page its drawn, filled symbol covers against the area its
// built piece covers from above, and how far one is not in the other. Arguments: I/N a part, --all every row.
import { inPaths, layer, pathRings, random, ray, read } from "./measure.mjs";
import { execFileSync } from "node:child_process";
const all = JSON.parse(execFileSync("node", ["dist/cli.js", "manifest", "--json"], { maxBuffer: 1e8 })).fixtureCategories;
const [part, of] = (process.argv.find((a) => /^\d+\/\d+$/.test(a)) ?? "0/1").split("/").map(Number);
const SIZES = [[600, 600], [1200, 600], [2000, 1000], [2400, 1200], [900, 1800], [3000, 900]];
function shapes(svg) {
  const out = [];
  for (const [, tag, at] of svg.matchAll(/<(path|polygon|rect|circle|ellipse) ([^>]*)>/g)) {
    const g = (k) => new RegExp(`(?:^| )${k}="([^"]*)"`).exec(at)?.[1];
    if (g("fill") === "none" && tag === "path" && !/Z/.test(g("d"))) continue;
    const n = (k) => Number(g(k) ?? 0);
    const turn = g("transform"); if (turn) { out.odd = true; continue; }
    if (tag === "path") out.push({ rule: "nonzero", rings: pathRings(g("d")).filter((r) => r.length > 2) });
    else if (tag === "polygon") out.push({ rule: "nonzero", rings: [g("points").trim().split(/\s+/).map((p) => p.split(",").map(Number))] });
    else if (tag === "rect") out.push({ rule: "nonzero", rings: [[[n("x"), n("y")], [n("x") + n("width"), n("y")], [n("x") + n("width"), n("y") + n("height")], [n("x"), n("y") + n("height")]]] });
    else { const rx = n("rx") || n("r"), ry = n("ry") || n("r"); out.push({ rule: "nonzero", rings: [Array.from({ length: 48 }, (_, i) => [n("cx") + rx * Math.cos((i * Math.PI) / 24), n("cy") + ry * Math.sin((i * Math.PI) / 24)])] }); }
  }
  return out;
}
let runs = 0;
for (const c of all.filter((_, i) => i % of === part)) {
  const rows = [];
  for (const [w, d] of SIZES) {
    const r = read(`plan "F" { units mm wall id=s exterior thickness 100 { (0,0) (8000,0) (8000,8000) (0,8000) close } room id=a at (0,0) size 8000x8000 furniture ${c} id=f at (2000,2000) size ${w}x${d} }`);
    if (!r.levels) continue;
    runs++;
    const svg = r.levels[0].svg, ink = shapes(["A-FURN", "P-SANR-FIXT", "L-PLNT", "L-SITE", "M-HVAC", "A-FLOR"].map((k) => layer(svg, k)).join("").replace(/<(polygon|path)[^>]*(A-FLOR)[^>]*>/g, ""));
    const own = ink.filter((s) => s.rings.every((q) => q.every(([x, y]) => x > 1700 && x < 2300 + w && y > 1700 && y < 2300 + d)));
    const sh = r.nodes.filter((n) => n.kind === "furniture").flatMap((n) => n.shells), rnd = random(7);
    let p = 0, m = 0, both = 0;
    for (let i = 0; i < 400; i++) {
      const q = [2000 + w * rnd(), 2000 + d * rnd(), 0], a = inPaths(q, own), b = ray(sh, 2, q).length > 0;
      p += a; m += b; both += a && b;
    }
    rows.push([w, d, p / 400, m / 400, both / (p + m - both || 1)]);
  }
  const worst = Math.min(...rows.map((r) => r[4]));
  if (worst < 0.75 || process.argv.includes("--all")) console.log(c.padEnd(18), worst.toFixed(2), rows.map((r) => `${r[0]}x${r[1]} plan ${(100 * r[2]).toFixed(0)}% 3D ${(100 * r[3]).toFixed(0)}%`).join("; "));
}
console.log(JSON.stringify({ runs }));
