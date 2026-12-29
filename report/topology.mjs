import { compile, describe } from "../dist/index.js";
import { path, polar, measure, crossings, N } from "./reference.mjs";
import { readFileSync } from "node:fs";
export const read = (name) => readFileSync(new URL(name + ".arch", import.meta.url), "utf8");
export function topology(test) {
  for (const name of ["cross", "simple", "shallow"]) {
    test(name, read(name), (src) => {
      const shallow = name === "shallow";
      const tail = shallow
        ? []
        : name === "simple"
          ? [[1300, -19920]]
          : [
              [20000, -24000],
              [1300, -19920],
              [-20000, -24000],
            ];
      function sample(n) {
        // Local tangent coordinate u and rationalized sag above the chord.
        const h = Math.hypot(3000, 200),
          r = 100000,
          k = Math.sqrt(r * r - h * h);
        const curve = shallow
          ? path((t) => {
              const u = h * (2 * t - 1),
                v = (h * h - u * u) / (Math.sqrt(r * r - u * u) + k);
              return [3000 + (3000 * u + 200 * v) / h, 200 + (200 * u - 3000 * v) / h];
            }, n)
          : path((t) => polar(0, 0, 20000, Math.PI * (1 + t)), n);
        return [crossings(curve, tail), ...measure(curve.concat(tail))];
      }
      const [hits, area, perimeter] = sample(N),
        coarse = sample(N / 2);
      if (hits !== coarse[0] || Math.abs(area - coarse[1]) > 0.00001 || Math.abs(perimeter - coarse[2]) > 0.001)
        throw Error(name);
      const codes = compile(src)
        .diagnostics.filter((d) => d.severity === "error")
        .map((d) => d.code);
      const d = describe(src, { facts: ["quantities"] });
      const row = d.quantities?.rooms[0];
      const actual = codes.join(",") || [d.rooms[0].area_m2, row.perimeter_centreline_mm].join("/");
      const expected = hits ? "E_ROOM_POLY_SELF_INTERSECT" : [area.toFixed(2), Math.round(perimeter)].join("/");
      return [actual === expected ? [] : ["ring"], { actual, expected, hits }];
    });
  }
}
