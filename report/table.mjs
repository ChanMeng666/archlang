// F1: the drawn table top and chairs of two tables of one size, against the parts of the built pieces.
import { readFileSync } from "node:fs";
import { layer, pathRings, read } from "./measure.mjs";
const r = read(readFileSync(new URL("./cases/dining-table.arch", import.meta.url), "utf8")), l = r.levels[0];
const ext = (ps) => [Math.min(...ps.map((p) => p[0])), Math.min(...ps.map((p) => p[1])), Math.max(...ps.map((p) => p[0])), Math.max(...ps.map((p) => p[1]))].map((v) => Math.round(v));
const drawn = [...layer(l.svg, "A-FURN").matchAll(/<path d="([^"]*)" fill="#\w+"/g)].map((m) => ext(pathRings(m[1]).flat()));
for (const id of ["dining", "meeting"]) {
  const n = l.nodes.find((n) => n.id === id), mine = drawn.filter((b) => b[0] >= n.box[0] - 20 && b[2] <= n.box[3] + 20).sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
  const tops = n.shells.filter((s) => s.box[2] > 700 && s.box[5] - s.box[2] <= 40).map((s) => ext([s.box.slice(0, 2), s.box.slice(3, 5)])).sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
  const size = (b) => `${b[2] - b[0]} x ${b[3] - b[1]} mm at (${b[0]},${b[1]})`;
  console.log(`${id}: drawn top ${size(mine[0])}, other drawn filled parts ${mine.length - 1}; built top ${size(tops[0])}, shells ${n.shells.length}, highest ${n.box[5]} mm`);
  console.log("  shells:", n.shells.map((s) => `${s.slot} ${s.box.map(Math.round).join(",")}`).join(" | "));
}
