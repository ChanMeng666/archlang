import { describe } from "../dist/index.js";
import { read } from "./topology.mjs";
import { path, inside, round } from "./reference.mjs";
export function extra(test) {
  for (const name of ["bay", "bay-line", "bay-open"])
    test(name, read(name), (src) => {
      const actual = describe(src).windows[0].room;
      const room = [
        [0, 0],
        [6000, 0],
        [6000, 3000],
        [0, 3000],
      ];
      // Sample the radial sightline between the top of the outer arc and the floor.
      const blocked = path((t) => [3000, -3000 + 3200 * t]).some(([x, y]) => {
        if (name === "bay-open") return false;
        return name === "bay-line" ? Math.abs(y + 1000) < 100 : Math.abs(Math.hypot(x - 3000, y - 4000) - 5000) < 100;
      });
      const expected = !blocked && inside([3000, 200], room) ? "r" : null;
      return [actual === expected ? [] : ["bay"], { actual, expected, blocked }];
    });
  for (const name of ["triangle", "triangle-moved", "decimal", "decimal-origin"])
    test(name, read(name), (src) => {
      const d = describe(src, { facts: ["quantities"], netFloorRings: true });
      const r = d.rooms[0],
        q = d.quantities.rooms[0],
        wall = name.startsWith("triangle");
      // Integer square mm. For the 5:12:13 triangle, the inward parallel is
      // 12x+5y=24000-13*100. Its intercepts on x=100 and y=100 give the legs.
      const gross = wall ? (2000 * 4800) / 2 : (12500 * 24008) / 20;
      const net = wall ? (1750 * 4200) / 2 : gross;
      const cents = (mm) => Math.floor((mm + 5000) / 10000) / 100;
      const actual = [r.area_m2, r.net_area_m2, q.area_net_m2, d.totals.net_floor_area_m2];
      const expected = [gross, net, net, net].map(cents);
      return [actual.join() === expected.join() ? [] : ["tie"], { actual, expected, netMM2: round(net) }];
    });
}
