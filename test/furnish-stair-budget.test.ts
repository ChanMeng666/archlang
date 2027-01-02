/** A storey whose stairs the check could not measure is not one whose stairs need no clear floor: `finish` leaves its
 *  rooms empty and says why. */
import { expect, it } from "vitest";
import { finish, lintCoverage } from "../src/index.js";

const plan = (stairs: number, walls: number, points: number) => `plan "Budget" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3600) (0,3600) close }
  room id=bed at (0,0) size 4000x3600 label "Bedroom" uses bedroom
  window on w at 2000 width 1200
  door on w at 9000 width 900
${Array.from({ length: walls }, (_, k) => {
  const run = Array.from({ length: points }, (_, i) => `(${i * 400},${40000 + k * 2000 + (i % 2) * 300})`);
  return `  wall id=p${k} partition thickness 100 { ${run.join(" ")} }`;
}).join("\n")}
${Array.from({ length: stairs }, (_, i) => `  stair id=s${i} at (${6000 + i * 1200},0) size 1000x3000 dir up`).join("\n")}
}
`;
const skipped = (src: string) =>
  lintCoverage(src)!
    .families.find((f) => f.family === "stairs")!
    .skipped?.map((s) => s.reason);

it("past the stair check's work limit no room of the storey is furnished", { timeout: 30_000 }, () => {
  const src = plan(300, 10, 670);
  expect(skipped(src)).toContain("stair-budget");
  const { changes, unresolved } = finish(src, { only: "furnish" });
  expect(changes).toEqual([]);
  expect(unresolved).toHaveLength(1);
  expect(unresolved[0]).toMatchObject({ stage: "furnish", room: "bed" });
  expect(unresolved[0]!.reason).toContain("`stair-budget`");
});

it("within it, and with no stair, the room is furnished as before", () => {
  const within = plan(3, 1, 5);
  expect(skipped(within)).not.toContain("stair-budget");
  for (const src of [within, plan(0, 1, 5)])
    expect(finish(src, { only: "furnish" }).changes.map((c) => c.room)).toContain("bed");
});
