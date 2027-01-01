// Winders: on the arc of radius width/2 round the inner corner, the middle of wedge i of n must stand
// (risers before + i + 1) risers above the floor. Worked by hand from the written pieces, in twelve poses.
import { ray, read } from "./measure.mjs";
let runs = 0, points = 0, bad = 0;
for (const n of [2, 3, 4, 5, 8]) for (const last of [false, true]) for (const rot of [0, 90, 180, 270]) for (const m of ["", " mirror x", " mirror y"]) {
  const W = 1000, body = `flight at (0,0) size 2000x${W} risers 7 landing at (2000,0) size ${W}x${W} winders ${n}${last ? " turn right" : ` flight at (2000,${W}) size ${W}x1200 risers 5`}`;
  const sh = "wall id=w exterior thickness 200 { (-6000,-6000) (6000,-6000) (6000,6000) (-6000,6000) close } room id=a at (-6000,-6000) size 12000x12000";
  const r = read(`plan "W" {\n units mm\n component u() { stair id=s dir up width ${W} { ${body} } }\n component d() { stair id=s dir down width ${W} { ${body} } }\n level 0 height 3000 { ${sh} place u() as k at (0,0) rotate ${rot}${m} }\n level 1 height 2800 { ${sh} void id=v at (-4000,-4000) size 8000x8000 place d() as k at (0,0) rotate ${rot}${m} }\n}`);
  if (!r.levels) { console.log(n, last, r.errors?.[0]?.message ?? r.refusal); continue; }
  runs++;
  const fact = r.levels[0].d.stairs[0], rise = 3000 / fact.risers;
  const l = (fact.landings ?? [])[0];
  // the place turns about the component's own box: take the offset from describe's box of the stair
  const e = r.levels[0].ir.elements.find((q) => q.kind === "stair");
  const a = (rot * Math.PI) / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
  const mv = ([x, y]) => { if (m === " mirror x") x = -x; if (m === " mirror y") y = -y; return [x * c - y * s, x * s + y * c]; };
  const D = last ? W : W + 1200, cs = [[0, 0], [3000, D]].map(mv), lo = [Math.min(cs[0][0], cs[1][0]), Math.min(cs[0][1], cs[1][1])];
  const sh2 = r.nodes.filter((q) => q.kind === "stair" && !/rail|balus/.test(q.part ?? "")).flatMap((q) => q.shells);
  const b = [Math.min(...sh2.map((q) => q.box[0])), Math.min(...sh2.map((q) => q.box[1]))];
  for (let i = 0; i < n; i++) {
    const t = -Math.PI / 2 + ((i + 0.5) / n) * (Math.PI / 2);
    const q = mv([2000 + (W / 2) * Math.cos(t), W + (W / 2) * Math.sin(t)]);
    const h = ray(sh2, 2, [q[0] - lo[0] + Math.round(b[0]), q[1] - lo[1] + Math.round(b[1]), 0]).at(-1);
    points++;
    const want = rise * (7 + i) + 5;
    if (!h || Math.abs(h[1] - want) > 6) { bad++; if (bad < 8) console.log(`winders ${n} ${last ? "last" : "middle"} rotate ${rot}${m} wedge ${i + 1}: want ${want.toFixed(1)}, mesh ${h?.[1].toFixed(1)}; risers ${fact.risers} ${JSON.stringify(l)}`); }
  }
}
console.log(JSON.stringify({ runs, points, differing: bad }));
