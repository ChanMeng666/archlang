// Every furniture category, in all eight poses: the built piece must be the base piece carried by the same
// motion that carries the drawn symbol. Writes a contact sheet (HTML) with the argument --sheet FILE.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { layer, ray, read } from "./measure.mjs";
const all = JSON.parse(execFileSync("node", ["dist/cli.js", "manifest", "--json"], { maxBuffer: 1e8 })).fixtureCategories.map((c) => c.category ?? c.name ?? c);
const [part, of] = (process.argv.find((a) => /^\d+\/\d+$/.test(a)) ?? "0/1").split("/").map(Number);
const names = all.filter((_, i) => i % of === part);
const src = (c, pose, w = 2000, d = 1300) => {
  const [r, m] = pose, [x, y] = [3000, 3000];
  return `plan "F" { units mm wall id=s exterior thickness 100 { (0,0) (8000,0) (8000,8000) (0,8000) close } room id=a at (0,0) size 8000x8000 furniture ${c} id=f at (${x},${y}) size ${w}x${d} rotate ${r}${m ? " mirror" : ""} }`;
};
const pts = (r) => { const s = new Set(); for (const n of r.nodes) if (n.kind === "furniture") for (const q of n.shells) for (const t of q.t) for (const v of t) s.add(v); return [...s]; };
const cells = [];
let bad = 0, runs = 0;
for (const c of names) {
  const base = read(src(c, [0, false]));
  if (base.errors) { console.log(c, base.errors[0].message); continue; }
  const bs = pts(base);
  for (const r of [0, 90, 180, 270]) for (const m of [false, true]) {
    const q = read(r % 180 ? src(c, [r, m], 1300, 2000) : src(c, [r, m])); // `size` is the footprint on the page
    if (q.errors) { console.log(c, r, m, q.errors[0].message); continue; }
    runs++;
    const e = q.levels[0].ir.elements.find((e) => e.kind === "furniture"), b = base.levels[0].ir.elements.find((e) => e.kind === "furniture");
    const mid = (e) => { const w = e.size?.w ?? e.w, h = e.size?.h ?? e.h; return [e.at.x + w / 2, e.at.y + h / 2]; };
    const [cx, cy] = mid(b), a = (r * Math.PI) / 180;
    // the plan's own centre comes from describe's box, so the two readings are compared only up to the motion
    const box = (ps) => [Math.min(...ps.map((p) => p[0])), Math.min(...ps.map((p) => p[1])), Math.max(...ps.map((p) => p[0])), Math.max(...ps.map((p) => p[1]))];
    const moved = bs.map(([x, y, z]) => { let u = x - cx; const v = y - cy; if (m) u = -u; return [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a), z]; });
    const is = pts(q), A = box(moved), B = box(is);
    const key = (p, b) => `${Math.round((p[0] - b[0]) / 2)},${Math.round((p[1] - b[1]) / 2)},${Math.round(p[2] / 2)}`;
    const near = (p, b, set) => { for (const i of [0, -2, 2]) for (const j of [0, -2, 2]) for (const k of [0, -2, 2]) if (set.has(key([p[0] + i, p[1] + j, p[2] + k], b))) return true; return false; };
    const sB = new Set(is.map((p) => key(p, B))), miss = moved.filter((p) => !near(p, A, sB)).length;
    if (miss) { bad++; console.log(`${c} rotate ${r}${m ? " mirror" : ""}: ${miss} of ${moved.length} corners elsewhere`); }
  }
  const n = base.nodes.filter((n) => n.kind === "furniture"), sh = n.flatMap((n) => n.shells), top = Math.max(1, ...n.map((n) => n.box[5]));
  const px = [];
  for (let y = 0; y < 27; y++) for (let x = 0; x < 41; x++) { const h = ray(sh, 2, [2980 + x * 50 + 7.3, 2980 + y * 50 + 7.7, 0]); const v = h.length ? h.at(-1)[1] / top : 0; px.push(`<rect x="${x * 5}" y="${y * 5}" width="5" height="5" fill="hsl(${240 - 240 * v} 80% ${h.length ? 50 : 97}%)"/>`); }
  const ink = layer(base.levels[0].svg, "A-FURN") + layer(base.levels[0].svg, "P-SANR-FIXT");
  cells.push(`<td><b>${c}</b> ${Math.round(top)}<br><svg width=205 height=135 viewBox="2950 2950 2100 1400" fill="none">${ink}</svg><br><svg width=205 height=135>${px.join("")}</svg></td>`);
}
console.log(JSON.stringify({ categories: names.length, poses: runs, differing: bad }));
const at = process.argv.indexOf("--sheet");
if (at > 0) writeFileSync(process.argv[at + 1], `<table style="font:12px sans-serif">${cells.map((c, i) => (i % 9 ? c : `<tr>${c}`)).join("")}</table>`);
