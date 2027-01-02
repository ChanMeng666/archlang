import { drawView } from "../packages/archlang-3d/dist/index.js";
import * as core from "../dist/index.js";
import { makeNodeWorld } from "../packages/archlang-3d/dist/node.js";
export { core, drawView };
export function parse(svg) {
  const denom = +/data-scale="1:([\d.]+)"/.exec(svg)?.[1];
  const segs = [];
  for (const g of svg.matchAll(/<g data-layer="([^"]+)"[\s\S]*?<\/g>/g))
    for (const p of g[0].matchAll(/<path(?: class="([^"]*)")? d="([^"]*)"/g)) {
      let x, y;
      for (const c of p[2].matchAll(/([MHVLZ])([-\d. ]*)/g)) {
        const n = c[2].trim().split(/[ ]+/).map(Number);
        const q = [x, y];
        if (c[1] === "M") {
          [x, y] = n;
          continue;
        }
        if (c[1] === "H") x = n[0];
        else if (c[1] === "V") y = n[0];
        else if (c[1] === "L") [x, y] = n;
        else continue;
        segs.push({ layer: g[1], cls: p[1], a: q, b: [x, y] });
      }
    }
  const texts = [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>([^<]*)<\/text>/g)].map((m) => ({
    x: +m[1],
    y: +m[2],
    t: m[3],
  }));
  const circles = [...svg.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="([-\d.]+)"/g)].map((m) => ({
    x: +m[1],
    y: +m[2],
  }));
  for (const c of circles) c.t = texts.find((t) => Math.abs(t.x - c.x) < 0.01 && Math.abs(t.y - c.y) < 3)?.t;
  return { denom, segs, texts, circles };
}
