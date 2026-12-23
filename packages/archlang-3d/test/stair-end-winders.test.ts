/**
 * A stair that ends on winders in the 3D package (card ST.4, #532): what each reader takes the edge it is
 * left by to be. Worked by hand on one flight 2800 mm long, 1000 mm wide, and four winders: the drawing
 * gives 10 treads, so 11 risers to the winders, 3 between them and one off the last: 15, of 200 mm on a
 * 3000 mm storey. The last winder therefore stands at 2800 mm, one riser under the floor above.
 */
import { lint } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type MeshNode, stairRisers, validateScene3D, walkBuilding } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import { openEdges, signedVolume } from "../src/node.js";
import { sectionView } from "../src/section/view.js";
import { WORLD } from "./corpus.js";
import { check, stairBodies } from "./section-oracle.js";

const MM = 1000;
type Turn = "left" | "right";

const run = (dir: "up" | "down", turn: Turn): string => `stair id=s dir ${dir} width 1000 {
      flight at (3000,3000) size 1000x2800
      landing at (3000,2000) size 1000x1000 winders 4 turn ${turn}
    }`;
const VOID = "void id=v polygon (3000,2000) (4000,2000) (4000,5800) (3000,5800)";
const shell = (id: string): string =>
  `wall id=w${id} exterior thickness 200 { (0,0) (7000,0) (7000,8000) (0,8000) close }
    room id=r${id} at (0,0) size 7000x8000 label "R" uses hall`;
/** Two storeys, 3000 mm the lower: the stair climbs towards the top of the sheet and turns. */
const house = (turn: Turn, upper = VOID, stop = run("down", turn)): string => `plan "Two" {
  units mm
  level 1 "G" height 3000 {
    ${shell("1")}
    door id=d at (6000,8000) width 900 wall w1
    ${run("up", turn)}
  }
  level 2 "U" height 2600 {
    ${shell("2")}
    ${stop}
    ${upper}
  }
}
`;
function sceneOf(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r.scene;
}
const stairNode = (nodes: MeshNode[]): MeshNode => nodes.find((n) => n.kind === "stair" && !n.part)!;
const tops = (n: MeshNode): number[] =>
  n.shells.map((s) => Math.max(...s.positions.filter((_, i) => i % 3 === 1))).sort((a, b) => a - b);

describe.each(["left", "right"] as const)("turning %s", (turn) => {
  const scene = sceneOf(house(turn));
  const mesh = buildMesh(scene);
  const stair = scene.levels[0]!.stairs[0]!;

  it("Scene3D carries the core's exit, on both stops, and validates", () => {
    expect(scene.levels.map((l) => l.stairs[0]!.landings![0]!.exit)).toEqual([turn, turn]);
    expect(stair.landings![0]!.winders).toHaveLength(4);
    expect(validateScene3D(scene)).toEqual([]);
    const bad = structuredClone(scene);
    (bad.levels[0]!.stairs[0]!.landings![0] as { exit: string }).exit = "up";
    expect(validateScene3D(bad)).not.toEqual([]);
  });

  it("climbs 15 risers of 200 mm, the count the core's lint reads", () => {
    expect(stairRisers(stair.flights!, stair.landings)).toBe(15);
    const n = stairNode(mesh.nodes);
    expect(n.extras.risers).toBe(15);
    // Ten treads and four winders over a 5 mm floor finish, the last one riser under the floor above.
    const t = tops(n);
    expect(t).toHaveLength(14);
    expect(t).toEqual(t.map((_, k) => 5 * MM + 200 * MM * (k + 1)));
    const said = lint(house(turn), { ruleset: { stairDrawnMaxRiseMm: 100, stairMaxRiseMm: 1000, stairMinGoingMm: 1 } });
    expect(said.find((d) => d.code === "W_STAIR_RISER_TOO_HIGH")!.message).toContain("on 15 risers (");
    for (const s of n.shells) {
      expect(openEdges(s)).toBe(0);
      expect(signedVolume(s)).toBeGreaterThan(0);
    }
  });

  it("the edge stepped off by has no balustrade; the outer sides of the winders do", () => {
    const sides = mesh.assumptions
      .filter((a) => a.rule === "stair-balustrade-side" && a.field.startsWith("side(landing 1"))
      .filter((a) => a.value === "open")
      .map((a) => a.field);
    expect(mesh.assumptions.map((a) => a.field)).not.toContain(`side(landing 1, ${turn})`);
    expect(sides.sort()).toEqual([`side(landing 1, ${turn === "left" ? "right" : "left"})`, "side(landing 1, top)"]);
  });

  it("sections show the winders on their waist, as the check builds them for itself", () => {
    const c = collectMesh(scene);
    expect(c.leftOut.filter((l) => l.kind === "stair")).toEqual([]);
    const parts = c.solids.filter((s) => s.kind === "stair");
    expect(parts).toHaveLength(14);
    expect(Math.max(...parts.map((p) => p.z1))).toBe(2800 * MM);
    for (const view of [
      { kind: "section", look: "up", at: 2500 * MM + 37 },
      { kind: "section", look: "right", at: 3500 * MM + 37 },
      { kind: "section", look: "left", at: 3200 * MM + 37 },
    ] as const) {
      expect(stairBodies(scene, c.mesh, view).length).toBeGreaterThan(0);
      const got = check(c, view, sectionView(c, view).bands, 200, 1, scene);
      expect(got.uniform.samples).toBeGreaterThan(0);
      expect([...got.uniform.wrong, ...got.aimed.wrong], JSON.stringify(view)).toEqual([]);
    }
  });

  it("a person walks up the flight, round the winders and off across the exit, and back", () => {
    const [low, high] = walkBuilding(scene.levels);
    const out = turn === "left" ? -1 : 1;
    // From below the foot (y 5800) up the middle of the flight, then sideways off the landing.
    let p = low!.place(3500, 6400, 0, 0)!;
    const start = p.position[1];
    p = low!.move(p, 3900, 0);
    expect(p.stair).toEqual({ id: "s", from: 1, to: 2 });
    const corner = p.position[1];
    p = low!.move(p, 0, out * 300);
    expect(p.position[1]).toBeGreaterThan(corner);
    p = low!.move(p, 0, out * 1000);
    expect(p.stair).toBeUndefined();
    expect(p.level).toBe(2);
    expect(p.position[1]).toBe(start + 3000);
    let q = high!.move(p, 0, out * -1300);
    expect(q.stair).toEqual({ id: "s", from: 1, to: 2 });
    q = high!.move(q, -3900, 0);
    expect(q.level).toBe(1);
    expect(q.position[1]).toBe(start);
  });

  it("the closed side of the winders is not a way off", () => {
    const [low] = walkBuilding(scene.levels);
    let p = low!.move(low!.place(3500, 6400, 0, 0)!, 3900, 0);
    p = low!.move(p, 0, (turn === "left" ? 1 : -1) * 2000);
    // Still on the stair, inside the landing.
    expect(p.stair).toEqual({ id: "s", from: 1, to: 2 });
    expect(Math.abs(p.position[0] - 3500)).toBeLessThan(500);
  });
});

it("a mirrored plan builds the mirrored stair", () => {
  const vertices = (src: string, flip: boolean) =>
    buildMesh(sceneOf(src))
      .nodes.filter((n) => n.kind === "stair" && !n.part)
      .map((n) => [
        n.key,
        n.shells
          .map((s) => {
            const pts: string[] = [];
            for (let i = 0; i < s.positions.length; i += 3)
              pts.push(
                [flip ? 7_000_000 - s.positions[i]! : s.positions[i], s.positions[i + 1], s.positions[i + 2]].join(),
              );
            return [...new Set(pts)].sort().join(";");
          })
          .sort(),
      ]);
  // The stair stands on x 3000 to 4000 of 7000: its own mirror place.
  expect(vertices(house("left"), true)).toEqual(vertices(house("right"), false));
});

it("a stop drawn `dir down` alone is built from the storey below, with the same exit", () => {
  const src = house("left").replace(run("up", "left"), "");
  const n = stairNode(buildMesh(sceneOf(src)).nodes);
  expect(n.extras.from_storey_above).toBe(true);
  expect(n.extras.risers).toBe(15);
});

it("the ground surface it arrives on is the one past the exit", () => {
  const outside = (surface: string) => `plan "Yard" {
  units mm
  datum level 1
  level 0 "Cellar" height 2300 {
    wall id=c exterior thickness 300 { (0,0) (9000,0) (9000,9000) (0,9000) close }
    room id=k at (0,0) size 9000x9000 label "Cellar"
    stair id=out dir up width 1000 {
      flight at (-3000,5000) size 1000x2000
      landing at (-3000,4000) size 1000x1000 winders 3 turn left
    }
  }
  level 1 "Ground" height 2600 {
    wall id=w exterior thickness 300 { (0,0) (9000,0) (9000,9000) (0,9000) close }
    room id=m at (0,0) size 9000x9000 label "Main"
    ${surface}
  }
  site { ground -600 }
}
`;
  const said = (surface: string) =>
    buildMesh(sceneOf(outside(surface))).assumptions.filter((a) => a.rule === "outdoor-on-ground-at-stair");
  // West of the winders (their exit), and north of them (where a level flight would have gone on).
  expect(said("outdoor paving id=west at (-5000,4000) size 2000x1000").map((a) => a.id)).toEqual(["west"]);
  expect(said("outdoor paving id=north at (-3000,2000) size 1000x2000")).toEqual([]);
});
