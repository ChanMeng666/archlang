/** A shower's `drain channel` in 3D (#2855): not built yet, and said so, one row a shower. */
import { expect, it } from "vitest";
import { adaptPlan, type Scene3D } from "../src/index.js";

const shower = (drain: string): string => `furniture shower id=s at (200,200) size 1000x1400${drain}`;
const plan = (body: string): string => `plan "S" {\n  units mm\n  ${body}\n}\n`;

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r.scene;
}
const rows = (source: string) =>
  sceneOf(source).meta.assumptions.flatMap((a) => (a.rule === "shower-channel-omitted" ? [`${a.kind} ${a.id}`] : []));
const room = "room id=r at (0,0) size 4000x4000\n  walls from rooms exterior 200 partition 100\n  ";

it("has a row for a shower with a channel, builds the shower of the plan without it, and none for that one", () => {
  const [without, written] = ["", " drain channel top offset 100"].map((d) => plan(room + shower(d))) as [
    string,
    string,
  ];
  expect(rows(without)).toEqual([]);
  expect(rows(written)).toEqual(["furniture s"]);
  const levels = (src: string) => JSON.stringify(sceneOf(src).levels, (k, v) => (k === "span" ? undefined : v));
  expect(levels(written)).toBe(levels(without));
});

it("has one for each on its own storey, and for each instance of a component", () => {
  const both = plan(
    `level 0 { ${room}${shower("")} }\n  level 1 { ${room}${shower(" drain channel left")}\n furniture shower id=t at (2000,200) size 900x900 }`,
  );
  expect(rows(both)).toEqual(["furniture s"]);
  const placed = plan(
    `component c() { ${shower(" drain channel top")} }\n  ${room}place c() as p at (0,0)\n  place c() as q at (2600,0) mirror x`,
  );
  expect(rows(placed)).toEqual(["furniture p.s", "furniture q.s"]);
});
