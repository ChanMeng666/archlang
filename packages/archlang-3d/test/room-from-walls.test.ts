/** The reported storey must reach the mesh through the public core adapter. */
import { it, expect } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";

const survey = `plan "Haus" {
  units mm
  dims auto walls
  north 74
  accTitle "Haus: Erdgeschoß"
  level 1 "Erdgeschoß" {
    wall id=w_aussenflur exterior thickness 720 { (360,360) (7190,360) }
    wall id=w_aussenkuecheflur exterior thickness 660 { (7190,360) (7190,7640) }
    wall id=w_aussenkueche exterior thickness 720 { (360,7640) (7190,7640) }
    wall id=w_aussenterasse exterior thickness 720 { (360,360) (360,7640) }
    wall id=w_kuecheflur partition thickness 200 { (720,2660) (4520,2660) }
    wall id=w_flurbad partition thickness 210 { (4625,720) (4625,2900) }
    wall id=w_kuechebad partition thickness 200 { (4620,2050) (6790,2050) }
    column id=saeule at (3280,4065) size 430x440
    room id=flur from walls at (1000,1000) label "Flur" uses hall
    door on w_kuecheflur at 3220 width 840 swing out hinge near end
    door id=haustuer on w_aussenflur at 3535 width 1010 hinge near end
    room id=kueche from walls at (1000,3000) label "Küche" uses kitchen
    room id=bad from walls at (5000,1000) label "Bad" uses bath
  }
}`;
const twin = survey
  .replace("from walls at (1000,1000)", "at (360,360) size 4265x2300")
  .replace("from walls at (1000,3000)", "polygon (4625,2050) (7190,2050) (7190,7640) (360,7640) (360,2660) (4625,2660)")
  .replace("from walls at (5000,1000)", "at (4625,360) size 2565x1690");

function geometry(src: string) {
  const out = adaptPlan(src);
  if (!out.ok) throw new Error(out.refusal.code);
  const level = out.scene.levels[0]!;
  const nodes = buildMesh(out.scene).nodes;
  return {
    floors: level.floors.map((f) => [f.id, f.polygon]),
    walls: level.walls.map((w) => [w.id, w.body]),
    solids: nodes.filter((n) => n.kind === "floor" || n.kind === "wall").map((n) => [n.kind, n.id, n.shells]),
  };
}

it("takes the kitchen finish to the six axes, preserving both doorway cuts and the wall bodies", () => {
  const got = geometry(survey);
  expect(got.floors).toHaveLength(3);
  expect(got.walls).toHaveLength(7);
  expect(got.solids.length).toBeGreaterThanOrEqual(10);
  expect(got).toEqual(geometry(twin));
});
