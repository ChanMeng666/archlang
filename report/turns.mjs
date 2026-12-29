import { compile, describe, lint } from "../dist/index.js";
import { read } from "./topology.mjs";
import { inside, path, polar, round, point, swingError } from "./reference.mjs";
export function turns(test) {
  for (const name of ["turn", "turn-poly", "chair", "chair-poly"])
    test(name, read(name), (src) => {
      const c = compile(src);
      const arc = c.scene.nodes.find((n) => n.layer === "doors" && n.prim.t === "arc").prim;
      const between = describe(src).doors[0].between;
      const plusX = inside(
        [3200, 0],
        [
          [3000, -2000],
          [5000, -2000],
          [5000, 1000],
          [3000, 1000],
        ],
      );
      const x = Math.sqrt(3000 ** 2 - 400 ** 2);
      const hinge = [x, -400],
        tip = [x + (plusX ? 800 : -800), -400];
      const err = swingError(arc, hinge, [x, 400], tip);
      const blocked = lint(src).some((d) => d.code === "W_SWING_OBSTRUCTED");
      const expectedHit =
        name.startsWith("chair") &&
        inside([3350, -150], [hinge, ...path((t) => polar(x, -400, 800, (t * Math.PI) / 2))]);
      const ok = err < 0.001 && blocked === expectedHit && between.join() === "exterior,r";
      return [
        ok ? [] : ["turn"],
        {
          between,
          tip: point(arc.start).map(round),
          expected: tip.map(round),
          maxError: round(err),
          blocked,
          expectedHit,
        },
      ];
    });
  test("strip", read("strip"), (src) => {
    let gap = 900;
    for (const [x, y] of path((t) => polar(0, 0, 2900, t * Math.PI)))
      if (Math.abs(x) < 500) gap = Math.min(gap, y - 2400);
    const front = describe(src).furniture[0].clear.front;
    const warnings = lint(src).map((d) => d.code);
    return [[], { front, physicalGap: round(gap), warnings, limit: "ADR 0029 section 4" }];
  });
}
