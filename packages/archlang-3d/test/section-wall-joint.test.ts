/** RM9.747 J1. At the far wall face the wall and roof are both cut. Only the overhang has a free underside. */
import { expect, it } from "vitest";
import { adaptPlan } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import { sectionView, withRoofs } from "../src/section/view.js";

const hip = "edges eave eave eave eave";
const pitches = [...Array.from({ length: 41 }, (_, i) => i + 10), 60, 75];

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

// The main-and-wing roof with its west wall at x=1500. Where the wing trims the main slope,
// a third corner height makes the rounded fall direction drift 1 µm sideways in 10 m.
for (const pitch of [33, 37]) {
  it.each(["up", "down"] as const)(
    `keeps both wall faces under the ${pitch} degree wing junction looking %s`,
    (look) => {
      const plan = adaptPlan(`plan "Wing" {
        level 2 height 2570 slab 250 clear 2240 {
          wall id=main exterior thickness 420 { (1500,4400) (11500,4400) (11500,11940) (1500,11940) close }
          wall id=wing exterior thickness 420 { (5900,0) (11500,0) (11500,4400) (5900,4400) close }
          roof overhang 400 wall main ridge x pitch ${pitch} eaves 1250 ceiling 1340 flat 2240
          roof overhang 400 wall wing ridge y pitch 20 eaves 2550 ceiling 2100 flat 2240
        }
      }`);
      if (!plan.ok) throw new Error(plan.refusal.message);
      const of = withRoofs(collectMesh(plan.scene));
      if (!of) throw new Error("Missing wing roof");
      for (const y of [4189, 4190, 4191, 4609, 4610, 4611]) {
        const { lines } = sectionView(of, { kind: "section", look, at: y * 1000 });
        const z = 1250 - 150 + (y - 4190) * Math.tan((pitch * Math.PI) / 180);
        const x = (u: number) => Math.round((look === "up" ? u : -u) / 1000);
        // Read the underside west of the wing (5900 - 210 - 400), including the free overhang.
        const spans = lines
          .filter((l) => l.kind === "cut" && Math.abs(l.z0 / 1000 - z) < 0.02 && Math.abs(l.z1 / 1000 - z) < 0.02)
          .map(({ u0, u1 }): [number, number] => [Math.min(x(u0), x(u1)), Math.max(x(u0), x(u1))])
          .filter(([left]) => left < 5290)
          .sort(([a], [b]) => a - b);
        const cut = look === "up" ? y >= 4190 && y < 4610 : y > 4190 && y <= 4610;
        const want =
          y < 4400
            ? [[890, 5290]]
            : [
                [890, 1290],
                [1710, 5290],
              ];
        expect(spans, String(y)).toEqual(cut ? [[890, 1290]] : want);
      }
    },
  );
}
