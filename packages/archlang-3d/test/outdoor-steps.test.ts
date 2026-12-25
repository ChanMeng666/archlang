/**
 * Entrance steps in 3D (card RM9.432, #1587; `docs/plans/product-roadmap/design/entrance-steps.md` § 3D): the
 * treads and the landing with the height the core reports, on every side, on a flat ground and on a terrain, in a
 * mirrored and a turned instance; flat, with the reason, where the plan states no height; and the same bytes as
 * before for a plan without the clause. The heights are worked out here by hand, never read from the module.
 */
import { describe, expect, it } from "vitest";
import * as core from "@chanmeng666/archlang";
import {
  adaptPlan,
  buildMesh,
  drawView,
  type Mesh3D,
  type MeshNode,
  type Pt,
  type Scene3D,
  validateScene3D,
  viewMesh,
} from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import { buildScene3D } from "../src/scene3d/build.js";
import { terrainLooks } from "../src/scene3d/terrain.js";
import type { Level, Terrain } from "../src/scene3d/types.js";
import { undrawnOf } from "../src/scene3d/undrawn.js";
import { aboveGround } from "../src/section/draw.js";
import type { ViewLine } from "../src/section/lines.js";
import { sectionView } from "../src/section/view.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { StepsPlace } from "../src/mesh/steps-place.js";
import { MAX_OPENED_FLIGHTS, MAX_STEP_TREADS, settleSteps, treadsOf } from "../src/mesh/steps.js";
import { openEdges, replayPayload, signedVolume } from "../src/node.js";
import { sha256 } from "../../../test/helpers/digest.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";
import { NO_STEPS_MESHES } from "./pins.js";

const HOUSE = `wall id=w exterior thickness 240 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=hall at (0,0) size 6000x4000 label "Hall" uses hall`;
const plan = (inside: string, site = ""): string =>
  `plan "Entrance" {\n  units mm\n  ${site ? `site { ${site} }` : ""}\n  ${HOUSE}\n  ${inside}\n}`;
/** The design's own example: a 1200 × 1500 landing left of the door, one tread, 340 mm down. */
const PODEST = "outdoor id=podest paving at (-1320,990) size 1200x1500 steps down left risers 2 going 300";

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code} ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  return r.scene;
}
const meshOf = (source: string): Mesh3D => {
  const m = buildMesh(sceneOf(source));
  for (const n of m.nodes)
    for (const s of n.shells) {
      expect(openEdges(s), n.key).toBe(0);
      expect(signedVolume(s), n.key).toBeGreaterThan(0);
    }
  return m;
};
const nodeAt = (m: Mesh3D, key: string): MeshNode => {
  const n = m.nodes.find((x) => x.key === key);
  if (!n) throw new Error(`no node ${key} among ${m.nodes.map((x) => x.key).join(" ")}`);
  return n;
};
type Box = { x: [number, number]; y: [number, number]; z: [number, number] };
/** Each shell of a node as its plan box and its foot and top, mm. */
const boxes = (m: Mesh3D, key: string): Box[] =>
  nodeAt(m, key).shells.map(({ positions }) => {
    const span = (k: number): [number, number] => {
      const v = positions.filter((_, i) => i % 3 === k);
      return [Math.min(...v) / 1000, Math.max(...v) / 1000];
    };
    return { x: span(0), y: span(2), z: span(1) };
  });
const rows = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule);
const planeOf = (m: Mesh3D) => replayPayload(m, { title: "t", svg: '<svg viewBox="0 0 100 100"></svg>' }).ground;
const STEPS = "L1/outdoor:podest:steps";
const LANDING = "L1/outdoor:podest";

describe("the design's example: one tread, 340 mm down", () => {
  const m = meshOf(plan(`${PODEST} drop 340`));

  it("stands one block from the foot to half way up, and the landing solid to the foot", () => {
    expect(boxes(m, STEPS)).toEqual([{ x: [-1620, -1320], y: [990, 2490], z: [-340, -170] }]);
    expect(boxes(m, LANDING)).toEqual([{ x: [-1320, -120], y: [990, 2490], z: [-340, 0] }]);
    expect(nodeAt(m, LANDING).extras.thickness_mm).toBe(340);
    expect(nodeAt(m, STEPS).extras).toMatchObject({ surface: "paving", steps: "down", risers: 2, drop_mm: 340 });
    expect(nodeAt(m, STEPS).extras.colour).toBe(nodeAt(m, LANDING).extras.colour);
  });

  it("says what was built and from which height", () => {
    expect(rows(m, "outdoor-steps-solid")).toEqual([
      {
        kind: "outdoor",
        id: "podest",
        field: "steps(L1)",
        value: { dir: "down", treads: 1, drop_mm: 340, drop_from: "authored", surface_mm: 0, foot_mm: -340 },
        provenance: "derived",
        rule: "outdoor-steps-solid",
      },
    ]);
    expect(rows(m, "outdoor-steps-flat")).toEqual([]);
    expect(rows(m, "outdoor-steps-start-at-floor")).toEqual([]);
  });

  it("takes the viewer's plane down to the foot, and leaves it at the floor without the clause", () => {
    expect(planeOf(m)).toEqual({ y: -340_000 });
    expect(rows(m, "ground-plane-viewer-only")[0]?.value).toMatchObject({ steps_foot_mm: -340 });
    const flat = meshOf(plan(PODEST.replace(/ steps.*/, "")));
    expect(planeOf(flat)).toEqual({ y: 0 });
    expect(rows(flat, "ground-plane-viewer-only")[0]?.value).not.toHaveProperty("steps_foot_mm");
    // The file has no ground plane: the mesh gets no `ground` from the steps.
    expect(m).not.toHaveProperty("ground");
  });

  it("leaves a surface without the clause its 50 mm", () => {
    const two = meshOf(plan(`${PODEST} drop 340\n  outdoor id=side paving at (7000,0) size 1000x1000`));
    expect(boxes(two, "L1/outdoor:side")[0]?.z).toEqual([-50, 0]);
  });
});

describe("every side, down and up", () => {
  // A 1000 × 1000 landing at (7000,1000), 4 risers of 100 mm, 250 mm treads: 3 treads.
  const near = (k: number): [number, number] => [250 * k, 250 * (k + 1)];
  const at: Record<string, (k: number) => Omit<Box, "z">> = {
    top: (k) => ({ x: [7000, 8000], y: [1000 - near(k)[1], 1000 - near(k)[0]] }),
    bottom: (k) => ({ x: [7000, 8000], y: [2000 + near(k)[0], 2000 + near(k)[1]] }),
    left: (k) => ({ x: [7000 - near(k)[1], 7000 - near(k)[0]], y: [1000, 2000] }),
    right: (k) => ({ x: [8000 + near(k)[0], 8000 + near(k)[1]], y: [1000, 2000] }),
  };
  const landing = (dir: string, side: string) =>
    meshOf(
      plan(`outdoor id=podest deck at (7000,1000) size 1000x1000 steps ${dir} ${side} risers 4 going 250 drop 400`),
    );
  for (const side of ["top", "bottom", "left", "right"]) {
    it(`down ${side}: each tread from the foot up to its own top`, () => {
      const m = landing("down", side);
      expect(boxes(m, STEPS)).toEqual([0, 1, 2].map((k) => ({ ...at[side]!(k), z: [-400, -100 * (k + 1)] })));
      expect(boxes(m, LANDING)[0]?.z).toEqual([-400, 0]);
      expect(planeOf(m)).toEqual({ y: -400_000 });
    });
    it(`up ${side}: each tread stands on the surface's level`, () => {
      const m = landing("up", side);
      expect(boxes(m, STEPS)).toEqual([0, 1, 2].map((k) => ({ ...at[side]!(k), z: [0, 100 * (k + 1)] })));
      expect(boxes(m, LANDING)[0]?.z).toEqual([-50, 0]);
      expect(planeOf(m)).toEqual({ y: 0 });
    });
  }

  it("rounds no height or depth twice: 64 risers of a drop and a going that do not divide", () => {
    const m = meshOf(
      plan(
        "outdoor id=podest paving at (7000,1000) size 1000x1000 steps down right risers 64 going 280.123 drop 10001",
      ),
    );
    const treads = boxes(m, STEPS);
    expect(treads).toHaveLength(63);
    for (const [i, t] of treads.entries()) {
      expect(t.z[0]).toBe(-10001);
      expect(Math.abs(t.z[1] + (10001 * (i + 1)) / 64)).toBeLessThanOrEqual(0.0005001);
      expect(Math.abs(t.x[1] - 8000 - 280.123 * (i + 1))).toBeLessThanOrEqual(0.0010001);
      expect(t.x[0]).toBe(i === 0 ? 8000 : treads[i - 1]?.x[1]);
    }
  });

  it("keeps the 50 mm of a landing whose steps go down less than that", () => {
    const m = meshOf(plan(`${PODEST} drop 40`));
    expect(boxes(m, LANDING)[0]?.z).toEqual([-50, 0]);
    expect(boxes(m, STEPS)[0]?.z).toEqual([-40, -20]);
  });
});

describe("on a flat ground", () => {
  it("takes the height from the ground, keeps the landing at the floor and lays the path on the ground", () => {
    const m = meshOf(plan(`${PODEST}\n  outdoor id=path gravel at (-4000,990) size 2380x1500`, "ground -340"));
    expect(boxes(m, STEPS)[0]?.z).toEqual([-340, -170]);
    expect(boxes(m, LANDING)[0]?.z).toEqual([-340, 0]);
    expect(boxes(m, "L1/outdoor:path")[0]?.z).toEqual([-390, -340]);
    expect(rows(m, "outdoor-steps-solid")[0]?.value).toMatchObject({ drop_from: "ground", foot_mm: -340 });
    // The declared ground is the author's: the plane stays there, whole.
    expect(planeOf(m)).toEqual({ y: -340_000 });
  });

  it("is what `describe()` reports, not a second reading", () => {
    const source = plan(PODEST.replace("risers 2", "risers 3"), "ground -410");
    const s = core.describe(source).outdoor?.[0]?.steps;
    const m = meshOf(source);
    const tops = boxes(m, STEPS).map((b) => b.z[1]);
    const riser = s?.riser as number;
    expect(s?.drop).toBe(410);
    expect(boxes(m, STEPS)[0]?.z[0]).toBe(s?.foot_level);
    expect(tops[0]).toBeCloseTo(-riser, 2);
    expect(tops[1]).toBeCloseTo(-2 * riser, 2);
  });

  /** Whether the plane has a triangle over the plan point, mm. */
  const covers = (g: ReturnType<typeof planeOf>, [px, py]: Pt): boolean => {
    const a = g?.area;
    if (!a) return true;
    for (let t = 0; t < a.indices.length; t += 3) {
      const [u, v, w] = [0, 1, 2].map((k): Pt => {
        const i = 3 * (a.indices[t + k] as number);
        return [(a.positions[i] as number) / 1000, (a.positions[i + 2] as number) / 1000];
      }) as [Pt, Pt, Pt];
      const side = (p: Pt, q: Pt) => Math.sign((q[0] - p[0]) * (py - p[1]) - (q[1] - p[1]) * (px - p[0]));
      if (Math.abs(side(u, v) + side(v, w) + side(w, u)) === 3) return true;
    }
    return false;
  };

  it("opens the viewer's plane over steps whose treads go under the ground, and only over them", () => {
    // Treads at -100, -200 and -300 on a ground at -200; then a flight whose lowest tread is at the ground itself.
    const m = meshOf(plan(`${PODEST.replace("risers 2", "risers 4")} drop 400`, "ground -200"));
    const g = planeOf(m);
    expect(g?.y).toBe(-200_000);
    expect(covers(g, [-2003, 1503])).toBe(false);
    expect(covers(g, [-2303, 1503])).toBe(true);
    expect(planeOf(meshOf(plan(`${PODEST} drop 400`, "ground -200")))).toEqual({ y: -200_000 });
  });

  it("opens it for steps up out of a sunken yard", () => {
    const m = meshOf(`plan "Area" {
  units mm
  datum level 1
  site { ground -100 }
  level 0 "Cellar" height 2400 {
    ${HOUSE}
    outdoor id=yard paving at (-1320,990) size 1200x1500 steps up left risers 4 going 300 drop 2300
  }
  level 1 "Ground" height 2600 {
    ${HOUSE.replace("id=w", "id=w1").replace("id=hall", "id=hall1")}
  }
}`);
    // The cellar's floor is 0 on the levels' z and the ground 2300.
    expect(boxes(m, "L0/outdoor:yard:steps").map((b) => b.z)).toEqual([
      [0, 575],
      [0, 1150],
      [0, 1725],
    ]);
    const g = planeOf(m);
    expect(g?.y).toBe(2_300_000);
    expect(covers(g, [-703, 1503])).toBe(false);
    expect(covers(g, [-2003, 1503])).toBe(false);
    expect(covers(g, [-2303, 1503])).toBe(true);
  });

  it("says so and opens nothing over more flights than the limit", () => {
    const flights = Array.from(
      { length: MAX_OPENED_FLIGHTS + 1 },
      (_, i) =>
        `outdoor id=s${i} deck at (${10_000 + (i % 25) * 3000},${Math.floor(i / 25) * 2000}) size 500x500 steps down right risers 3 going 250 drop 600`,
    );
    const over = buildMesh(sceneOf(plan(flights.join("\n"), "ground -300")));
    expect(over.ground).toEqual({ z: -300_000 });
    expect(rows(over, "ground-plane-over-steps").map((a) => a.value)).toEqual([
      { opened: false, flights_below_the_ground: MAX_OPENED_FLIGHTS + 1, limit: MAX_OPENED_FLIGHTS },
    ]);
    const at = buildMesh(sceneOf(plan(flights.slice(1).join("\n"), "ground -300")));
    expect(at.ground?.area?.indices.length).toBeGreaterThan(0);
    expect(rows(at, "ground-plane-over-steps")).toEqual([]);
  }, 30_000);

  it("stands what is on the landing at the floor, and the fence beside it on the ground", () => {
    const m = meshOf(
      plan(
        `${PODEST}
  fence id=on post { (-1220,1100) (-220,1100) }
  fence id=off post { (-1220,5000) (-220,5000) }`,
        "ground -340",
      ),
    );
    const foot = (id: string) => Math.min(...boxes(m, `L1/fence:${id}`).map((b) => b.z[0]));
    expect(foot("on")).toBe(0);
    expect(foot("off")).toBe(-340);
  });
});

describe("on a terrain", () => {
  const sheet = (z: number) =>
    `terrain { tri (-4000,-1000,${z}) (0,-1000,${z}) (0,5000,${z}) tri (-4000,-1000,${z}) (0,5000,${z}) (-4000,5000,${z}) }`;
  /** The bare ground's area, m². */
  const bare = (m: Mesh3D): number =>
    nodeAt(m, "L1/outdoor:terrain:ground").shells.reduce((sum, s) => sum + signedVolume(s) / (50_000 * 1e12), 0);

  it("records one opening where terrain triangles cut a lawn over the steps (RM9.499)", () => {
    const lawn = "outdoor id=lawn lawn at (-4000,0) size 3500x4000";
    const m = meshOf(plan(`${lawn}\n  ${PODEST} drop 340`, sheet(-150)));
    expect(rows(m, "outdoor-open-over-steps").map((a) => a.id)).toEqual(["lawn"]);
  });

  it("keeps the landing at the floor and runs on under steps that stand over it", () => {
    const m = meshOf(plan(`${PODEST} drop 340`, sheet(-340)));
    expect(boxes(m, STEPS)[0]?.z).toEqual([-340, -170]);
    expect(boxes(m, LANDING)[0]?.z).toEqual([-340, 0]);
    // 4 × 6 m less the house's 120 mm of wall over 4.24 m.
    expect(bare(m)).toBeCloseTo(24, 5);
    expect(planeOf(m)).toBeUndefined();
  });

  it("is open over a flight it would cover, landing by its floor and treads by their own height", () => {
    // Treads at -100, -200, -300, foot -400; the ground at -150 is over two of them, so open over the 3 of 300 mm.
    const m = meshOf(plan(`${PODEST.replace("risers 2", "risers 4")} drop 400`, sheet(-150)));
    expect(bare(m)).toBeCloseTo(24 - 0.12 * 4.24 - 0.9 * 1.5, 5);
  });

  it("opens a lawn there too, and lays one written after the landing on it", () => {
    const lawn = "outdoor id=lawn lawn at (-4000,0) size 3500x4000";
    const m = meshOf(plan(`${PODEST.replace("risers 2", "risers 4")} drop 400\n  ${lawn}`, sheet(-150)));
    const area = (top: number) =>
      nodeAt(m, "L1/outdoor:lawn").shells.reduce((sum, s) => {
        const y = s.positions.filter((_, i) => i % 3 === 1);
        const [lo, hi] = [Math.min(...y), Math.max(...y)];
        return Math.abs(hi / 1000 - top) < 2 ? sum + signedVolume(s) / ((hi - lo) * 1e12) : sum;
      }, 0);
    // 3.5 × 4 m: 820 mm of the landing's width is under it, and the whole flight.
    expect(area(0)).toBeCloseTo(0.82 * 1.5, 5);
    expect(area(-150)).toBeCloseTo(14 - 0.82 * 1.5 - 0.9 * 1.5, 5);
  });

  it("lays steps without a height on it with their landing", () => {
    const m = meshOf(plan(PODEST, sheet(-340)));
    expect(boxes(m, LANDING).every((b) => b.z[1] === -340)).toBe(true);
    expect(rows(m, "outdoor-steps-flat")[0]?.value).toEqual({ built: "flat", why: "no-height" });
  });
});

describe("no height", () => {
  it("builds the footprint flat with the surface, and says why", () => {
    for (const [dir, site] of [
      ["down", ""],
      ["up", ""],
      ["up", "ground -340"],
      ["down", "ground 100"],
    ] as const) {
      const m = meshOf(plan(PODEST.replace("down", dir), site));
      const z = site ? Number(site.slice(7)) : 0;
      expect(boxes(m, LANDING), `${dir} ${site}`).toEqual([{ x: [-1620, -120], y: [990, 2490], z: [z - 50, z] }]);
      expect(m.nodes.some((n) => n.part === "steps")).toBe(false);
      expect(rows(m, "outdoor-steps-flat")).toEqual([
        {
          kind: "outdoor",
          id: "podest",
          field: "steps(L1)",
          value: { built: "flat", why: "no-height" },
          provenance: "default",
          rule: "outdoor-steps-flat",
        },
      ]);
      expect(rows(m, "outdoor-steps-solid")).toEqual([]);
    }
  });

  const chain = (drop: string) =>
    plan(
      `outdoor id=a paving at (-1500,0) size 1200x1500 steps down left risers 2 going 300 drop 340
  outdoor id=b paving at (-3000,0) size 1200x1500 steps down left risers 3 going 300 ${drop}`,
      "ground -850",
    );

  it("lays a second flight flat where its start is not known", () => {
    const m = meshOf(chain(""));
    expect(boxes(m, "L1/outdoor:a:steps")[0]?.z).toEqual([-340, -170]);
    expect(boxes(m, "L1/outdoor:b")).toEqual([{ x: [-3600, -1800], y: [0, 1500], z: [-900, -850] }]);
    expect(rows(m, "outdoor-steps-flat").map((a) => [a.id, a.value])).toEqual([
      ["b", { built: "flat", why: "start-unknown" }],
    ]);
  });

  it("builds one whose `drop` is written from the storey's floor, and says that the start is not known", () => {
    const m = meshOf(chain("drop 510"));
    expect(boxes(m, "L1/outdoor:b:steps").map((b) => b.z)).toEqual([
      [-510, -170],
      [-510, -340],
    ]);
    expect(rows(m, "outdoor-steps-start-at-floor")).toEqual([
      {
        kind: "outdoor",
        id: "b",
        field: "steps_start_mm(L1)",
        value: 0,
        provenance: "default",
        rule: "outdoor-steps-start-at-floor",
      },
    ]);
  });

  it("builds a scene whose storeys were not asked for the height flat, and says so", () => {
    const r = adaptPlan(plan(`${PODEST} drop 340`), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    const m = buildMesh(buildScene3D(r.storeys, { coreVersion: "test" }));
    expect(rows(m, "outdoor-steps-flat")[0]?.value).toEqual({ built: "flat", why: "not-read" });
  });
});

describe("a mirrored and a turned instance", () => {
  const entrance = (place: string) =>
    meshOf(`plan "Instances" {
  units mm
  component entrance() {
    wall exterior thickness 240 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=hall at (0,0) size 6000x4000 label "Hall" uses hall
    outdoor id=podest paving at (-1320,990) size 1200x1500 steps down left risers 3 going 300 drop 510
  }
  place entrance() as h at (10000,10000) ${place}
}`);
  const steps = (m: Mesh3D): Box[] => {
    const n = m.nodes.find((x) => x.kind === "outdoor" && x.part === "steps");
    return boxes(m, n?.key ?? "");
  };
  it("carries the treads to the side the drawing has them on, at the same heights", () => {
    const heights = [
      [-510, -170],
      [-510, -340],
    ];
    for (const place of ["", "mirror x", "mirror y", "rotate 90", "rotate 180", "rotate 270", "rotate 90 mirror x"]) {
      const m = entrance(place);
      const got = steps(m);
      expect(
        got.map((b) => b.z),
        place,
      ).toEqual(heights);
      // Together they fill the footprint the core reports, and the first tread is the one at the landing.
      const n = m.nodes.find((x) => x.kind === "outdoor" && x.part === "steps") as MeshNode;
      const land = boxes(m, `L1/outdoor:${n.id}`)[0] as Box;
      const touches = (b: Box) =>
        b.x[0] === land.x[1] || b.x[1] === land.x[0] || b.y[0] === land.y[1] || b.y[1] === land.y[0];
      expect(got.map(touches), place).toEqual([true, false]);
      const across = (b: Box) => [b.x[1] - b.x[0], b.y[1] - b.y[0]].sort((p, q) => p - q);
      expect(got.map(across), place).toEqual([
        [300, 1500],
        [300, 1500],
      ]);
    }
    const [plain, mirrored, turned] = ["", "mirror x", "rotate 180"].map((p) => steps(entrance(p))[0] as Box);
    expect(new Set([plain?.x[0], mirrored?.x[0]]).size).toBe(2);
    expect(turned?.y).not.toEqual(plain?.y);
  });
});

describe("several storeys", () => {
  const house = (cellar: string, ground: string, site = "", datum = "") =>
    `plan "Two" {
  units mm
  ${datum}
  ${site ? `site { ${site} }` : ""}
  level 0 "Cellar" height 2400 { ${HOUSE}\n ${cellar} }
  level 1 "Ground" height 2600 { ${HOUSE.replace("id=w", "id=w1").replace("id=hall", "id=hall1")}\n ${ground} }
}`;
  it("starts each flight at its own storey's floor", () => {
    const m = meshOf(house("", PODEST, "ground -340", "datum level 1"));
    expect(boxes(m, STEPS)[0]?.z).toEqual([2060, 2230]);
    expect(boxes(m, LANDING)[0]?.z).toEqual([2060, 2400]);
  });
  it("lowers the viewer's plane for the lowest storey's steps only", () => {
    expect(planeOf(meshOf(house("", `${PODEST} drop 340`)))).toEqual({ y: 0 });
    const m = meshOf(house(`${PODEST} drop 340`, ""));
    expect(planeOf(m)).toEqual({ y: -340_000 });
    expect(planeOf(viewMesh(m, 2))).toBeUndefined();
  });
});

describe("the sheets", () => {
  const mark = "\n  section A (-3000,1500)->(7000,1500) look north";
  /** The lines of the section A as `[u0,z0,u1,z1]` mm that lie left of the house, below its floor. */
  const left = (source: string): number[][] => {
    const built = collectMesh(sceneOf(source));
    const { lines } = sectionView(built, { kind: "section", look: "up", at: 1_500_000 });
    return lines
      .filter((l) => l.u1 <= -120_000 && l.z0 <= 0 && l.cls === "site")
      .map((l) => [l.u0, l.z0, l.u1, l.z1].map((v) => v / 1000));
  };

  it("cut the landing and its treads down to the foot", () => {
    const lines = left(plan(PODEST.replace("risers 2", "risers 3"), "ground -510"));
    // The tops: the landing at 0, then -170 and -340, each over its own depth.
    for (const top of [
      [-1320, 0, -120, 0],
      [-1620, -170, -1320, -170],
      [-1920, -340, -1620, -340],
    ])
      expect(lines).toContainEqual(top);
    // The outer face of the last tread ends at the foot.
    expect(lines).toContainEqual([-1920, -510, -1920, -340]);
  });

  it("show no loose line under the house where the plan gives no ground and the steps lie in the earth", () => {
    const site: ViewLine = { kind: "cut", cls: "site", u0: 0, z0: -300, u1: 0, z1: -200, d0: 0, d1: 0, near: 0 };
    const own: ViewLine = { ...site, cls: "structure" };
    expect(aboveGround([site, own], 0, [[0, 1000]], true)).toEqual([own]);
    expect(aboveGround([{ ...site, u0: 500, u1: 500 }], 0, [[0, 1000]], true)).toHaveLength(1);
    // Without steps the line stays, as it always did.
    expect(aboveGround([site], 0, [[0, 1000]])).toEqual([site]);
    // On the sheet: the heights below the ground that a line reaches are the slab's own, 200 mm down.
    const r = drawView(plan(`${PODEST} drop 340${mark}`), { kind: "section", at: "A" });
    const bare = drawView(plan(`${PODEST.replace(/ steps.*/, "")}${mark}`), { kind: "section", at: "A" });
    if (!r.ok || !bare.ok) throw new Error("refused");
    const lines = (svg: string) =>
      svg.split("\n").filter((l) => /<(line|path|polyline)/.test(l) && !l.includes('class="poche"'));
    // The note of what is not drawn moves the whole drawing up: heights are read from the ground's own line.
    const placed = (svg: string) => {
      const all = lines(svg);
      const zero = Number(/ d="M[\d.]+ ([\d.]+)/.exec(all[0] ?? "")?.[1]);
      return all
        .filter((l) => /class="(cut|cut-secondary|storeys|levels)"/.test(l))
        .map((l) => l.replace(/([ML][\d.]+ |V)([\d.]+)/g, (_, to, y) => `${to}${(Number(y) - zero).toFixed(2)}`));
    };
    expect(placed(bare.svg).length).toBeGreaterThan(3);
    expect(placed(r.svg)).toEqual(placed(bare.svg));
  });

  it("say that treads in the earth are not drawn, once, and only then", () => {
    const count = (inside: string, site: string, ask: Parameters<typeof drawView>[1]) => {
      const r = drawView(plan(`${inside}${mark}`, site), ask);
      if (!r.ok) throw new Error(r.refusal.message);
      return r.svg.split("Not drawn: treads of outside steps at or below the ground line (flights: 1).").length - 1;
    };
    const sides = ["top", "bottom", "left", "right"] as const;
    for (const ask of [
      { kind: "section", at: "A" } as const,
      ...sides.map((side) => ({ kind: "elevation", side }) as const),
    ]) {
      expect(count(`${PODEST} drop 340`, "", ask)).toBe(1);
      expect(count(PODEST, "ground -340", ask)).toBe(0);
      expect(count(PODEST.replace(/ steps.*/, ""), "", ask)).toBe(0);
    }
  });
});

describe("what else reads the plan of an outdoor surface", () => {
  const twoStoreys = (upper: string, lower = "", site = "") => `plan "Two" {
  units mm
  ${site ? `datum level 0\n  site { ${site} }` : ""}
  level 0 "Low" height 2600 { ${HOUSE}\n ${lower} }
  level 1 "High" height 2600 {
    wall id=v exterior thickness 240 { (3000,0) (6000,0) (6000,4000) (3000,4000) close }
    room id=k at (3000,0) size 3000x4000 label "K"
    ${upper}
  }
}`;
  const terrace = "outdoor id=p deck at (1500,-120) size 1380x4240 steps down left risers 6 going 324 drop 900";

  it("a room under steps of the storey above is not called open", () => {
    const note = (source: string): boolean => {
      const r = drawView(source, { kind: "elevation", side: "bottom" });
      if (!r.ok) throw new Error(r.refusal.message);
      return r.svg.includes("no roof over part of the storey");
    };
    expect(note(twoStoreys(terrace))).toBe(false);
    expect(note(twoStoreys(terrace.replace(/ steps.*/, "")))).toBe(true);
  });

  it("a post under steps of the storey above keeps its top on a lower ground", () => {
    const post = "column id=c at (-3000,1000) size 200x200";
    const deck = "outdoor id=p deck at (-2000,0) size 1000x3000 steps down left risers 6 going 300 drop 900";
    const top = (upper: string) =>
      Math.max(...boxes(meshOf(twoStoreys(upper, post, "ground -300")), "L0/column:c").map((b) => b.z[1]));
    expect(top(deck)).toBe(2600);
    expect(top(deck.replace(/ steps.*/, ""))).toBe(2300);
  });

  it("steps within the walls' outline leave nothing undrawn there", () => {
    const source = (steps: string) =>
      plan(`outdoor id=p deck at (3000,120) size 1380x3760 ${steps}`).replace("size 6000x4000", "size 3000x4000");
    const undrawn = (steps: string) => undrawnOf(sceneOf(source(steps)).levels[0] as Level, new SlabCuts());
    expect(undrawn("steps down right risers 6 going 300 drop 900")).toEqual([]);
    expect(undrawn("")).toHaveLength(1);
  });

  it("a terrain counts the flight before it is cut", () => {
    const tri: Terrain["triangles"] = [
      [
        [-9e6, -9e6, 0],
        [9e6, -9e6, 0],
        [0, 9e6, 0],
      ],
    ];
    const looks = (source: string) => terrainLooks(tri, sceneOf(source).levels, 1e9);
    expect(looks(plan(`${PODEST} drop 340`))).toBeGreaterThan(looks(plan(PODEST.replace(/ steps.*/, ""))));
  });
});

describe("steps over a building", () => {
  const terrace = (outdoor: string, lower = "(0,0) (8000,0) (8000,4000) (0,4000)", size = "8000x4000") => `plan "Roof" {
  units mm
  site { ground -200 }
  level 0 height 2800 {
    wall id=w0 exterior thickness 200 { ${lower} close }
    room id=living at (0,0) size ${size}
  }
  level 1 height 2800 {
    wall id=w1 exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
    room id=bed at (0,0) size 4000x4000
    ${outdoor}
  }
}`;
  const DECK = "outdoor id=t deck at (4100,0) size 3900x4000 steps down right risers 17 going 250 drop 3000";

  // On the slab under it (card RM9.558) a surface lies 0.5 mm up, as any finish that would share its top does.
  it("a roof terrace keeps its 50 mm over the room, and its treads are solid past the wall only", () => {
    const m = meshOf(terrace(DECK));
    expect(boxes(m, "L1/outdoor:t")).toEqual([{ x: [4100, 8000], y: [0, 4000], z: [2750.5, 2800.5] }]);
    expect(nodeAt(m, "L1/outdoor:t").extras.thickness_mm).toBe(50);
    const treads = boxes(m, "L1/outdoor:t:steps");
    // The lower wall's outer face is at x 8100: nothing left of it reaches lower than 50 mm under its own top.
    for (const b of treads) if (b.x[0] < 8100) expect(b.z[1] - b.z[0]).toBeCloseTo(50, 2);
    expect(treads.filter((b) => b.z[0] === -200)).toHaveLength(16);
    expect(rows(m, "outdoor-steps-over-building").map((a) => a.value)).toEqual([
      { thickness_mm: 50, landing: true, treads: 1 },
    ]);
  });

  it("a landing half over the lower storey is solid on the clear half", () => {
    // The lower walls end at x 6100.
    const m = meshOf(terrace(DECK, "(0,0) (6000,0) (6000,4000) (0,4000)", "6000x4000"));
    expect(boxes(m, "L1/outdoor:t").sort((a, b) => a.x[0] - b.x[0])).toEqual([
      { x: [4100, 6100], y: [0, 4000], z: [2750.5, 2800.5] },
      { x: [6100, 8000], y: [0, 4000], z: [-200, 2800.5] },
    ]);
    expect(rows(m, "outdoor-steps-over-building")[0]?.value).toEqual({ thickness_mm: 50, landing: true, treads: 0 });
  });

  it("a porch over a cellar wider than the house leaves the cellar empty", () => {
    const m = meshOf(
      terrace("outdoor id=t paving at (4100,0) size 3000x2000 steps down right risers 2 going 300 drop 340").replace(
        "site { ground -200 }",
        "datum level 1\n  site { ground -340 }",
      ),
    );
    expect(boxes(m, "L1/outdoor:t")).toEqual([{ x: [4100, 7100], y: [0, 2000], z: [2750.5, 2800.5] }]);
    expect(boxes(m, "L1/outdoor:t:steps")).toEqual([{ x: [7100, 7400], y: [0, 2000], z: [2580, 2630] }]);
  });

  it("a building below the foot, and one that only touches the landing, change nothing", () => {
    const own = meshOf(plan(`${PODEST} drop 340`));
    expect(rows(own, "outdoor-steps-over-building")).toEqual([]);
    const above = meshOf(terrace(DECK.replace("drop 3000", "drop 100").replace("(4100,0)", "(8100,0)")));
    expect(boxes(above, "L1/outdoor:t")).toEqual([{ x: [8100, 12000], y: [0, 4000], z: [2700, 2800] }]);
  });
});

describe("a lawn over the whole lot", () => {
  const LAWN = "outdoor id=lawn lawn at (-9000,-9000) size 24000x22000";
  /** The highest top of a node's shells over a plan point, mm; `undefined` where it has none. */
  const topAt = (m: Mesh3D, key: string, [px, py]: Pt): number | undefined => {
    let top: number | undefined;
    for (const { positions: p, indices: t } of nodeAt(m, key).shells)
      for (let i = 0; i < t.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => {
          const v = 3 * (t[i + k] as number);
          return [p[v] as number, p[v + 2] as number, p[v + 1] as number];
        }) as [number[], number[], number[]];
        const side = (u: number[], w: number[]) =>
          Math.sign((w[0]! - u[0]!) * (py * 1000 - u[1]!) - (w[1]! - u[1]!) * (px * 1000 - u[0]!));
        if (Math.abs(side(a, b) + side(b, c) + side(c, a)) !== 3) continue;
        top = Math.max(top ?? Number.NEGATIVE_INFINITY, a[2]! / 1000);
      }
    return top;
  };
  const lot = (steps: string, site: string) => {
    const m = meshOf(plan(`${LAWN}\n  ${PODEST.replace(/steps .*/, steps)}`, site));
    return (p: Pt) => topAt(m, "L1/outdoor:lawn", p);
  };
  /** On the landing, on the first tread, on the second, and beside them. */
  const [ON, FIRST, SECOND, BESIDE]: Pt[] = [
    [-703, 1501],
    [-1403, 1501],
    [-1703, 1501],
    [-1403, 503],
  ] as Pt[];

  it("on a ground over the floor, is open over the landing and the steps up", () => {
    const top = lot("steps up left risers 3 going 300 drop 500", "ground 500");
    expect([ON, FIRST, SECOND, BESIDE].map((p) => top(p as Pt))).toEqual([undefined, undefined, undefined, 500]);
  });

  it("on a ground over the foot, is open over the flight, also where the lowest tread is level with it", () => {
    for (const risers of [5, 4]) {
      const top = lot(`steps down left risers ${risers} going 300 drop ${risers * 100}`, "ground -300");
      expect([FIRST, SECOND, BESIDE].map((p) => top(p as Pt))).toEqual([undefined, undefined, -300]);
    }
  });

  it("with no ground, is open over the flight on every side", () => {
    for (const [side, on] of [
      ["left", [-1403, 1501]],
      ["top", [-703, 903]],
      ["bottom", [-703, 2553]],
    ] as Array<[string, Pt]>) {
      const top = lot(`steps down ${side} risers 2 going 300 drop 340`, "");
      expect(top(on), side).toBeUndefined();
      // The lawn stops at the walls (RM9.557), so it covers nothing it has to be lifted off.
      expect(top([-3003, 503]), side).toBe(0);
    }
  });

  it("on the ground the steps lead to, stays whole under them", () => {
    const top = lot("steps down left risers 2 going 300", "ground -340");
    expect([ON, FIRST, BESIDE].map((p) => top(p as Pt))).toEqual([-340, -340, -340]);
    const m = meshOf(plan(`${LAWN}\n  ${PODEST}`, "ground -340"));
    expect(rows(m, "outdoor-open-over-steps")).toEqual([]);
  });

  it("records a raised lawn opened over just the landing, and only once over both (RM9.499)", () => {
    for (const z of [100, 500]) {
      const steps = "steps up left risers 3 going 300 drop 500";
      const m = meshOf(plan(`${LAWN}\n  ${PODEST.replace(/steps .*/, steps)}`, `ground ${z}`));
      expect(topAt(m, "L1/outdoor:lawn", ON!)).toBeUndefined();
      expect(topAt(m, "L1/outdoor:lawn", FIRST!)).toBe(z === 100 ? z : undefined);
      expect(rows(m, "outdoor-open-over-steps").map((a) => [a.id, a.value])).toEqual([["lawn", { opened: true }]]);
    }
  });

  it("keeps a surface wholly on the landing at the floor, with no hole to record", () => {
    const mat = "outdoor id=mat paving at (-1150,1130) size 800x1100";
    const m = meshOf(plan(`${mat}\n  ${PODEST} drop 340`, "ground 100"));
    expect(nodeAt(m, "L1/outdoor:mat").shells.length).toBeGreaterThan(0);
    expect(rows(m, "outdoor-open-over-steps")).toEqual([]);
  });

  it("keeps the lift it had, and says that it is open", () => {
    const m = meshOf(
      plan(`${LAWN}\n  outdoor id=path paving at (-9000,500) size 8000x3000\n  ${PODEST} drop 700`, "ground -300"),
    );
    expect(nodeAt(m, "L1/outdoor:path").extras.lift_mm).toBe(0.5);
    expect(rows(m, "outdoor-open-over-steps").map((a) => [a.id, a.value])).toEqual([
      ["lawn", { opened: true }],
      ["path", { opened: true }],
    ]);
  });

  it("leaves the outline the lifts are read from as it was, so that no pair is read hole by hole", () => {
    const { levels } = sceneOf(plan(`${LAWN}\n  ${PODEST} drop 340`));
    const clear = [(levels[0] as Level).outdoor[0]!.polygon];
    const parts = new Map([["lawn", { under: [], clear }]]);
    new StepsPlace(levels).open([{ flat: 0, parts } as never]);
    const lawn = parts.get("lawn") as { clear: unknown; off?: unknown[] };
    expect(lawn.clear).toBe(clear);
    expect(lawn.off).toHaveLength(1);
    expect(lawn.off?.[0]).not.toBe(clear[0]);
  });

  it("past the allowance stays whole, and says so", () => {
    const { levels } = sceneOf(plan(`${LAWN}\n  ${PODEST} drop 340`));
    const place = new StepsPlace(levels);
    expect(place.open([], 0).map((a) => a.value)).toEqual([
      { opened: false, why: "not cut: it is whole over the steps under it" },
    ]);
    expect(place.atFloor[0]?.size).toBe(0);
    expect(new StepsPlace(levels).open([], 1).map((a) => a.value)).toEqual([{ opened: true }]);
  });
});

describe("limits", () => {
  it("stands no more treads than the allowance, and builds the rest flat with the reason", () => {
    const three = Array.from(
      { length: 3 },
      (_, i) =>
        `outdoor id=s${i} paving at (${7000 + i * 5000},0) size 1000x1000 steps down right risers 5 going 250 drop 600`,
    ).join("\n");
    const { levels } = sceneOf(plan(three));
    const got = settleSteps(levels, 8);
    expect(got.levels[0]?.outdoor.map((o) => o.steps !== undefined)).toEqual([true, true, false]);
    expect(got.ledger.at(-1)?.value).toEqual({ built: "flat", why: "too many treads", treads: 4, limit: 8 });
    expect(settleSteps(levels, 12).ledger.every((a) => a.rule === "outdoor-steps-solid")).toBe(true);
    // The flat one takes in its flight; the scene handed in is as it was.
    expect(got.levels[0]?.outdoor[2]?.polygon.outer).toContainEqual([19_000_000, 0]);
    expect(levels[0]?.outdoor[2]?.steps).toBeDefined();
    expect(MAX_STEP_TREADS).toBeGreaterThan(12);
  });

  it("makes no tread without a height to show", () => {
    const { levels } = sceneOf(plan(`${PODEST} drop 0.0001`));
    expect(settleSteps(levels).ledger[0]?.value).toEqual({ built: "flat", why: "drop under 1 µm" });
    const s = { dir: "down", side: "left", risers: 3, run: 2, drop: 1 } as const;
    const square: Pt[] = [
      [0, 0],
      [1000, 0],
      [1000, 1000],
      [0, 1000],
    ];
    expect(treadsOf({ polygon: { outer: square } }, s, 0).map((t) => t.z)).toEqual([
      [-1, 0],
      [-1, -1],
    ]);
  });
});

describe("a plan without steps", () => {
  it("builds the Mesh3D and the viewer's plane it built before, byte for byte", () => {
    const got = Object.fromEntries(
      [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)].flatMap(([name, source]) => {
        const r = adaptPlan(source, { world: WORLD });
        if (!r.ok) return [];
        const mesh = buildMesh(r.scene);
        return [[name, sha256(JSON.stringify([mesh, planeOf(mesh) ?? null]))]];
      }),
    );
    expect(got).toEqual(NO_STEPS_MESHES);
  }, 60_000);

  it("hands the storeys back as they are", () => {
    const { levels } = sceneOf(plan("outdoor id=g lawn at (7000,0) size 3000x3000", "ground -300"));
    const got = settleSteps(levels);
    expect(got.levels).toBe(levels);
    expect(got.ledger).toEqual([]);
  });
});
