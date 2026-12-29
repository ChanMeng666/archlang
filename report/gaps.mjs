import { describe } from "../dist/index.js";
import { read } from "./topology.mjs";
import { path, polar, measure } from "./reference.mjs";

export function gaps(test) {
  for (const name of ["gap", "gap-circle", "gap-wide"])
    test(name, read(name), (src) => {
      const r = name === "gap-wide" ? 3000.02 : 3000.01;
      const [inner, outer, room] = [2800, 3000, r].map((rho) =>
        measure(path((u) => polar(0, 0, rho, 2 * Math.PI * u))),
      );
      const expected = [Number((room[0] - outer[0] + inner[0]).toFixed(2)), Math.round(room[1] + outer[1] + inner[1])];
      const d = describe(src, { facts: ["quantities"], netFloorRings: true });
      const q = d.quantities.rooms[0];
      const actual = [q.area_net_m2, q.perimeter_net_mm];
      return [
        actual.join() === expected.join() ? [] : ["perimeter-gap"],
        { actual, expected, rings: q.net_floor_rings_omitted ?? q.net_floor_rings.length },
      ];
    });
}
