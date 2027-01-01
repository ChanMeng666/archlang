// Rails of a stair, a hole and a balcony, authored on one or two sides and placed in eight poses: which sides of
// the page carry a rail in the mesh, against the sides describe() reports.
import { read } from "./measure.mjs";
let runs = 0, bad = 0;
const sidesOf = (ns, b) => { // sides of the page along which some rail shell runs
  const s = new Set();
  for (const n of ns) for (const h of n.shells) {
    const c = [(h.box[0] + h.box[3]) / 2, (h.box[1] + h.box[4]) / 2], w = h.box[3] - h.box[0], d = h.box[4] - h.box[1];
    if (Math.max(w, d) < 300) continue;
    if (d > w) s.add(Math.abs(c[0] - b[0]) < Math.abs(c[0] - b[2]) ? "left" : "right"); else s.add(Math.abs(c[1] - b[1]) < Math.abs(c[1] - b[3]) ? "top" : "bottom");
  }
  return [...s].sort().join(" ");
};
const show = process.argv.includes("--show");
for (const rot of [0, 90, 180, 270]) for (const mir of ["", " mirror x", " mirror y"]) {
  const cases = [
    ...["none", "left", "right", "all"].map((q) => ["stair", `stair id=s at (0,0) size 1000x2800 dir up rail ${q}`, `stair id=s at (0,0) size 1000x2800 dir down rail ${q}`]),
    ...["none", "top", "left bottom", "right", "all", "top left right"].map((q) => ["void", "", `void id=s at (0,0) size 1700x2800 rail ${q}`]),
    ...["none", "top", "left bottom", "right", "all", "top left right"].map((q) => ["outdoor", "", `outdoor id=s balcony at (0,0) size 1700x2800 rail ${q}`]),
  ];
  for (const [kind, lo, up] of cases) {
    const sh = (t) => `wall id=w exterior thickness 200 { (-6000,-6000) (6000,-6000) (6000,6000) (-6000,6000) close } room id=a at (-6000,-6000) size 12000x12000 ${t ? `place ${t}() as k at (${kind === "outdoor" ? "9000,0" : "0,0"}) rotate ${rot}${mir}` : ""}`;
    const src = `plan "R" {\n units mm\n ${lo ? `component lo() { ${lo} }` : ""}\n component up() { ${up} }\n level 0 height 2800 { ${sh(lo ? "lo" : "")} }\n level 1 height 2800 { ${sh("up")} ${lo ? "void id=v at (-5000,-5000) size 10000x10000 rail none" : ""} }\n}`;
    const r = read(src);
    if (!r.levels) { console.log(kind, r.errors?.[0]?.message ?? r.refusal); continue; }
    runs++;
    const l = r.levels[kind === "stair" ? 0 : 1], d = l.d;
    const e = kind === "stair" ? d.verticals.find((v) => v.kind === "stair") : kind === "void" ? d.voids.find((v) => /s$/.test(v.id)) : d.outdoor[0];
    const el = l.ir.elements.find((q) => q.kind === kind);
    const b = [el.at.x, el.at.y, el.at.x + el.size.w, el.at.y + el.size.h];
    const nodes = r.nodes.filter((n) => n.id === el.id && /rail|baluster/.test(n.part ?? "") && (kind === "stair" || n.level === l.level));
    const got = sidesOf(nodes, b);
    const want = [...(e.rail ?? ["?"])].sort().join(" ");
    if (got !== want) { bad++; if (bad < 20) console.log(`${kind} [${lo || up}] rotate ${rot}${mir}: describe "${want}", mesh "${got}"`, show ? JSON.stringify(b) : ""); }
  }
}
console.log(JSON.stringify({ runs, differing: bad }));
