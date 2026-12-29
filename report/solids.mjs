import { compile, describe, lint } from "../dist/index.js";
import { read } from "./topology.mjs";
import { measure, path, polar, round } from "./reference.mjs";

export function solids(test) {
  for (const name of ["in-cut", "in-wall", "no-cut"])
    test(name, read(name), (src) => {
      const [x, y, w, h] = name === "in-cut" ? [350, 1100, 230, 200] : [620, 1600, 70, 60];
      const cut = name !== "no-cut";
      // Integrate intersections of vertical slices of the box and the remaining annulus.
      let area = 0;
      for (let i = 0; i < 16384; i++) {
        const u = x + (w * (i + 0.5)) / 16384;
        if (cut && Math.abs(u) < 600) continue;
        const top = Math.max(y, Math.sqrt(1200 ** 2 - u * u));
        const bottom = Math.min(y + h, Math.sqrt(1800 ** 2 - u * u));
        area += (Math.max(0, bottom - top) * w) / 16384;
      }
      const hit = lint(src).find((d) => d.code === "W_FURNITURE_WALL_COLLISION");
      const edges = compile(src).scene.nodes.find((n) => n.layer === "doors" && n.prim.t === "path")?.prim.loops[0]
        .edges;
      const jambX = edges?.filter((e) => e.t === "line").map((e) => round(e.to.x));
      return [!!hit === area > 0 ? [] : ["jamb"], { hit: hit?.message ?? null, jambX, solidOverlapMM2: round(area) }];
    });
  for (const name of ["close", "return"])
    test(name, read(name), (src) => {
      const d = describe(src, { facts: ["quantities"] });
      const { perimeter_net_mm: p, area_net_m2: a } = d.quantities.rooms[0];
      const actual = [d.quantities.walls[0].length_centreline_mm, a, p];
      const alpha = Math.asin(100 / 2900);
      const net = measure(path((t) => polar(0, 0, 2900, alpha + t * (Math.PI - 2 * alpha))));
      const expected = [
        Math.round(measure(path((t) => polar(0, 0, 3000, t * Math.PI)))[1]),
        Number(net[0].toFixed(2)),
        Math.round(net[1]),
      ];
      return [actual.join() === expected.join() ? [] : ["close"], { actual, perLanguageReference: expected }];
    });
}
