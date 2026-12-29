import { compile, describe, lint } from "../dist/index.js";
import { read } from "./topology.mjs";
import { path, polar, inside, round, point, dist } from "./reference.mjs";

const disc = (r, n) => path((t) => polar(0, 0, r, t * Math.PI * 2), n);
export function limits(test) {
  for (const t of [200, 400, 410, 720]) {
    const name = "thick-" + t;
    test(name, read(name), (src) => {
      const floor = disc(3000 - t / 2);
      const d = describe(src),
        between = d.doors[0].between,
        room = d.windows[0].room;
      const holder = (y) => (inside([0, y], floor) ? "r" : "exterior");
      const expected = [holder(3000 + t), holder(3000 - t)];
      const codes = lint(src).map((d) => d.code);
      return [
        between.join() === expected.join() && room === holder(-3000 + t) ? [] : ["RM9.691"],
        { between, expected, room, codes },
      ];
    });
  }
  test("radial", read("radial"), (src) => {
    const c = compile(src);
    const texts = c.scene.nodes.filter((n) => n.prim.t === "text").map((n) => n.prim.value);
    const span = (r) => {
      const ys = disc(r).map((p) => p[1]);
      return round(Math.max(...ys) - Math.min(...ys));
    };
    return [
      [],
      {
        texts,
        radialSpans: [span(2900), span(3100)],
        codes: c.diagnostics.map((d) => d.code),
        status: "scope unclear",
      },
    ];
  });
  test("large", read("large"), (src) => {
    const d = describe(src),
      c = compile(src);
    const arc = c.scene.nodes.find((n) => n.layer === "doors" && n.prim.t === "arc").prim;
    const probes = [1, 51].map((f) => polar(0, 0, 99900, (-Math.PI * f) / 50));
    const check = (n) => {
      const room = disc(100000, n);
      return probes.map((p) => inside(p, room));
    };
    return [
      [],
      {
        between: d.doors[0].between,
        window: d.windows[0].room,
        codes: c.diagnostics.map((d) => d.code),
        tipRadius: round(dist([0, 0], point(arc.start))),
        dense: check(65536),
        chordal: check(48),
        status: "documented chordal attribution",
      },
    ];
  });
}
