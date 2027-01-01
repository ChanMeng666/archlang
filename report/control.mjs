// Negative controls: the same comparison must speak when one built piece is moved, shrunk or taken out.
import { compare } from "./compare.mjs";
import { read } from "./measure.mjs";
import { readFileSync } from "node:fs";
const src = readFileSync("examples/two-storey.arch", "utf8");
const move = (n, [dx, dy, dz]) => { for (const s of n.shells) { const seen = new Set(); for (const t of s.t) for (const v of t) if (!seen.has(v)) { seen.add(v); v[0] += dx; v[1] += dy; v[2] += dz; } s.box = s.box.map((b, i) => b + [dx, dy, dz][i % 3]); } n.box = n.box.map((b, i) => b + [dx, dy, dz][i % 3]); };
const first = (r, k, part) => r.nodes.find((n) => n.kind === k && (part === undefined || n.part === part));
const drop = (r, n) => { for (const l of r.levels) l.nodes = l.nodes.filter((m) => m !== n); r.nodes = r.nodes.filter((m) => m !== n); r.posed = r.posed.filter((m) => m.key !== n.key); };
const tests = {
  "nothing changed": () => {},
  "a wall 10 mm aside": (r) => move(first(r, "wall"), [10, 0, 0]),
  "a wall taken out": (r) => drop(r, first(r, "wall")),
  "a wall 10 mm up": (r) => move(first(r, "wall"), [0, 0, 10]),
  "a window's glass and frame 20 mm up": (r) => { const w = first(r, "window"); for (const n of r.nodes.filter((n) => n.id === w.id && n.kind === "window")) move(n, [0, 0, 20]); },
  "a floor taken out": (r) => drop(r, first(r, "floor")),
  "the slab taken out": (r) => drop(r, r.nodes.filter((n) => n.kind === "slab").at(-1)),
  "a stair 100 mm aside": (r) => move(first(r, "stair"), [100, 0, 0]),
  "a stair 10 mm up": (r) => move(first(r, "stair"), [0, 0, 10]),
  "a piece of furniture 20 mm aside": (r) => move(first(r, "furniture"), [20, 0, 0]),
  "a door leaf turned away": (r) => move(r.posed.find((n) => !n.part), [300, 300, 0]),
};
let missed = 0;
for (const [name, change] of Object.entries(tests)) {
  const r = read(src);
  change(r);
  const { out } = compare(r);
  if ((name === "nothing changed") !== (out.length === 0)) missed++;
  console.log(`${name}: ${out.length} differences ${[...new Set(out.map((o) => o.what.replace(/ \(.*/, "")))].slice(0, 3).join("; ")}`);
}
console.log(JSON.stringify({ controls: Object.keys(tests).length, missed }));
