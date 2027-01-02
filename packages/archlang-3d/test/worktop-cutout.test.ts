/** A sink or a hob set into a worktop that turns a corner (#2836): no hole is cut in the worktop yet, and said so. */
import { expect, it } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";

const TOP = "furniture worktop id=u back (100,2500) (100,100) (3700,100) (3700,2500) depth 600";
const rows = (body: string): string[] => {
  const r = adaptPlan(`plan "K" {\n  units mm\n  room id=k at (0,0) size 5000x4000\n  walls from rooms exterior 200 partition 100\n  ${body}\n}\n`);
  if (!r.ok) throw new Error(r.refusal.code);
  expect(buildMesh(r.scene).nodes.filter((n) => n.kind === "furniture").length).toBeGreaterThan(0);
  return r.scene.meta.assumptions.flatMap((a) =>
    a.rule === "worktop-cutout-omitted" ? [`${a.id}: ${/worktop \S+:/.exec(a.value as string)}`] : [],
  );
};

it("has a row for a sink or a hob in each run of the worktop, whichever line comes first", () => {
  const sink = "furniture kitchen_sink id=s at (1500,150) size 800x500";
  const hobs = ["100,1200) size 600x600 rotate 270", "3100,1900) size 600x600 rotate 90"].map(
    (at, i) => `furniture ${["hob", "stove"][i]} id=h${i} at (${at}`,
  );
  const all = ["s: worktop u:", "h0: worktop u:", "h1: worktop u:"];
  expect(rows([TOP, sink, ...hobs].join("\n"))).toEqual(all);
  expect(rows([sink, ...hobs, TOP].join("\n"))).toEqual(all);
});

it("has none for a sink beside the worktop, past its edge or in the room, or for another piece", () => {
  for (const at of ["3700,100) size 800x600", "1500,200) size 800x600", "1500,1500) size 800x600"])
    expect(rows(`${TOP}\nfurniture kitchen_sink id=s at (${at}`)).toEqual([]);
  expect(rows(`${TOP}\nfurniture fridge id=f at (1500,100) size 600x600`)).toEqual([]);
});
