/** RM9.747 J1. At the far wall face the wall and roof are both cut. Only the overhang has a free underside. */
import { expect, it } from "vitest";
import { adaptPlan } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import { sectionView, withRoofs } from "../src/section/view.js";

const hip = "edges eave eave eave eave";
const pitches = Array.from({ length: 41 }, (_, i) => i + 10);

for (const roof of ["ridge x", hip, "rise up", "rise down"]) {
  it.each(pitches)(`${roof} at %i degrees joins the wall up to its far face`, (pitch) => {
    const plan = adaptPlan(`plan "House" {
      wall exterior thickness 200 { (0,0) (7000,0) (7000,5000) (0,5000) close }
      roof overhang 300 ${roof} pitch ${pitch} eaves 3100
    }`);
    if (!plan.ok) throw new Error(plan.refusal.message);
    const of = withRoofs(collectMesh(plan.scene));
    if (!of) throw new Error("Missing pitched roof");
    for (const offset of [-1, 0, 1]) {
      const { lines } = sectionView(of, { kind: "section", look: "down", at: (5100 + offset) * 1000 });
      const run = roof === "rise down" ? 5200 + offset : -offset;
      const top = 3100 + run * Math.tan((pitch * Math.PI) / 180);
      // Read x from right to left. At each hip the level line ends where the run from
      // the adjacent eave equals the run from this one. Beyond it the underside slopes.
      const left = roof === hip ? -100 + run : -400;
      const right = 7000 - left;
      const spans = (z: number) =>
        lines
          .filter((l) => l.kind === "cut" && l.z0 === l.z1 && Math.abs(l.z0 / 1000 - z) < 0.02)
          .map((l) => [-Math.round(l.u1 / 1000), -Math.round(l.u0 / 1000)]);
      expect(spans(top), `top at ${offset}`).toEqual([[left, right]]);
      const exposed =
        offset > 0
          ? [[left, right]]
          : roof === hip
            ? []
            : [
                [7100, right],
                [left, -100],
              ];
      expect(spans(top - 150), `underside at ${offset}`).toEqual(exposed);
    }
  });
}
