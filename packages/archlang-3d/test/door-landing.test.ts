/** A single door across two storeys. Design §3.5, RM9.481, issue #2261. */
import { Group, Object3D } from "three";
import { describe, expect, it, vi } from "vitest";
import {
  adaptPlan,
  type Assumption,
  buildMesh,
  drawView,
  type Mesh3D,
  type Scene3D,
  validateScene3D,
  walkBuilding,
} from "../src/index.js";
import { collectMesh, landingSlots } from "../src/mesh/build.js";
import * as slab from "../src/mesh/slab.js";
import { sectionView } from "../src/section/view.js";
import { RoofCuts } from "../src/mesh/roof.js";
import { openLandingDoors } from "../src/scene3d/landing-doors.js";
import { checkShells } from "../src/node.js";
import { doorLeaves } from "../src/replay/leaves.js";
import { inside } from "./probe.js";
import { WORLD } from "./corpus.js";

const RULE = "landing-door-stops-at-storey-top";
const CORE = (
  dir: string,
): string => `wall id=n exterior thickness 300 { (4000,150) (11000,150) (11000,8000) (4000,8000) close }
    room id=r at (4150,300) size 6700x7550 label "Flur" uses hall
    stair id=st6 dir ${dir} width 1000 {
      flight at (8300,2000) size 1000x1300
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1560
    }`;
const house = (door: string, height = 2350): string => `plan "H" {
  units mm
  datum level 0
  level -1 "KG" height ${height} {
    ${CORE("up")}
    ${door}
  }
  level 0 "EG" height 2800 {
    ${CORE("down")}
    void id=v at (8300,300) size 2260x3260
  }
}`;
const DOOR = "door id=front on n at 5430 width 1010 on st6.landing swing inward";
const sceneOf = (src: string): Scene3D => {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  return r.scene;
};
const rows = (ledger: readonly Assumption[]) => ledger.filter((a) => a.rule === RULE);

const WELL = "void id=v at (8300,300) size 2260x3260";
// The positive control for the original limitation: the next wall runs further north.
// The slab still reaches over the doorway. Keep the original height and sheet checks.
const offset = (door: string) => house(door).replace(CORE("down"), CORE("down").replaceAll(",150)", ",-300)"));
const checked = (scene: Scene3D) => {
  const mesh = buildMesh(scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return mesh;
};
const span = (mesh: Mesh3D, part?: string) => {
  const found = mesh.nodes.filter((n) => n.kind === "door" && n.part === part);
  expect(found).toHaveLength(1);
  const ys = found[0]!.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1));
  return [Math.min(...ys), Math.max(...ys)];
};
const solid = (mesh: Mesh3D, kind: string, y: number, x = 9430000, z = 150000) =>
  mesh.nodes.some((n) => n.kind === kind && n.shells.some((s) => inside(s, [x, y, z])));

const projecting = (door: string) =>
  house(door)
    .replace("thickness 300", "thickness 300 height 5150")
    .replace(CORE("down"), 'room id=r at (4150,4300) size 6700x3000 label "Flur" uses hall');
const through = (scene: Scene3D, mesh?: Mesh3D) => {
  const low = walkBuilding(scene.levels, 1600, mesh)[0]!;
  const turn = low.move(low.place(8800, 3700, 0, 0)!, 2600, 0);
  return low.move(low.move(turn, 0, 630), 1350, 0).position[2];
};

describe("a door on a stair landing", () => {
  it("is ledgered once as drawn low, with its heights", () => {
    const scene = sceneOf(offset(DOOR));
    expect(rows(scene.meta.assumptions)).toEqual([
      {
        kind: "door",
        id: "front",
        field: "head_mm(L-1)",
        value: {
          drawn_low: "on a stair landing: its opening and leaf stop under the storey above",
          sill_mm: 1084.615,
          head_mm: 3184.615,
          wall_mm: 2350,
          reason: "could not cut both jambs in one aligned upper wall segment",
        },
        provenance: "derived",
        rule: RULE,
      },
    ]);
    const mesh = buildMesh(scene);
    expect(rows(mesh.assumptions)).toHaveLength(1);
    expect(checkShells(mesh).failures).toEqual([]);
  });

  it("stands on the landing and under the slab above, and the wall above it stays closed", () => {
    const mesh = buildMesh(sceneOf(offset(DOOR)));
    const ys = mesh.nodes
      .filter((n) => n.kind === "door" && n.id === "front")
      .flatMap((n) => n.shells.flatMap((s) => (s ? s.positions.filter((_, i) => i % 3 === 1) : [])));
    expect(Math.min(...ys)).toBe(1_084_615);
    expect(Math.max(...ys)).toBe(2_150_000);
    const upper = sceneOf(offset(DOOR)).levels[1]!;
    expect(upper.openings).toEqual([]);
  });

  it("is no row for a door on the floor, nor for one whose head is under its own wall's top", () => {
    expect(rows(sceneOf(house(DOOR.replaceAll(" on st6.landing", ""))).meta.assumptions)).toEqual([]);
    expect(rows(sceneOf(house(`${DOOR} head 1200`)).meta.assumptions)).toEqual([]);
  });

  it("is told on the sheet of an elevation", () => {
    const said = (door: string): string => {
      const r = drawView(offset(door), { kind: "elevation", side: "top" }, { world: WORLD });
      if (!r.ok) throw new Error(JSON.stringify(r));
      return r.svg;
    };
    const line = "Doors on a stair landing drawn too low, stopping under the storey above: 1.";
    const text = (svg: string): string => svg.replaceAll("&#39;", "'").replaceAll("&apos;", "'");
    expect(text(said(DOOR))).toContain(line);
    expect(text(said(DOOR.replaceAll(" on st6.landing", "")))).not.toContain("stair landing");
  });
});

describe("one door through both walls", () => {
  it("cuts from riser 6 of 13 to the head, including the wall strip beside the void", () => {
    const scene = sceneOf(house(DOOR));
    const [lower, upper] = scene.levels;
    const sill = Math.round((6 * 2350000) / 13);
    const head = sill + 2100000;
    expect(lower!.openings).toMatchObject([{ id: "front", sill, head, on: { stair: "st6", landing: 1 } }]);
    expect(upper!.openings).toMatchObject([
      { kind: "opening", source: { id: "front", kind: "door" }, sill: 0, head: 834615 },
    ]);
    expect(upper!.walls[0]!.cuts).toEqual([upper!.openings[0]!.id]);
    expect(sill - upper!.elevation).toBe(-1265385);
    expect(head - upper!.elevation).toBe(834615);
    expect(rows(scene.meta.assumptions)).toEqual([]);
    const mesh = checked(JSON.parse(JSON.stringify(scene)));
    expect(
      mesh.assumptions.filter((a) => a.rule.startsWith("landing-door-") || a.rule === "head-at-slab-above"),
    ).toEqual([]);
    expect(span(mesh)).toEqual([1084615, 3184615]);
    expect(span(mesh, "lining")).toEqual([sill, head]);
    expect(span(mesh, "casing")).toEqual([sill, head + 90000]);
    expect(mesh.nodes.filter((n) => n.kind === "opening")).toEqual([]);
    expect(solid(mesh, "wall", sill - 1)).toBe(true);
    expect(solid(mesh, "wall", head + 1)).toBe(true);
    for (const y of [sill + 1, 2349999, 2350001, head - 1]) {
      expect(solid(mesh, "wall", y)).toBe(false);
      expect(solid(mesh, "slab", y)).toBe(false);
    }
    expect(solid(mesh, "wall", 2600000, 8924999)).toBe(true);
    expect(solid(mesh, "wall", 2600000, 9935001)).toBe(true);
    expect(solid(mesh, "slab", 2250000, 8924999)).toBe(true);
    // No horizontal landing rail across the door at handrail height.
    expect(
      mesh.nodes
        .filter((n) => n.kind === "stair" && n.part === "rail")
        .some((n) =>
          n.shells.some(
            (s) =>
              Math.min(...s.positions.filter((_, i) => i % 3 === 2)) < 350000 &&
              Math.min(...s.positions.filter((_, i) => i % 3 === 0)) < 9430000 &&
              Math.max(...s.positions.filter((_, i) => i % 3 === 0)) > 9430000,
          ),
        ),
    ).toBe(false);
    expect(checkShells(buildMesh(scene, { doors: "plan" })).failures).toEqual([]);
  });

  it("does not invent a wall when the upper storey has none", () => {
    const scene = sceneOf(house(DOOR).replace(CORE("down"), CORE("down").slice(CORE("down").indexOf("room"))));
    expect(scene.levels[1]!.walls).toEqual([]);
    expect(rows(scene.meta.assumptions)).toMatchObject([
      { value: { reason: "could not cut both jambs in one aligned upper wall segment" } },
    ]);
    expect(span(checked(scene))).toEqual([1084615, 2350000]);
  });

  it.each(["straight", "curved"])("ignores close on a two-point %s upper wall at a landing door", (shape) => {
    const upper = CORE("down");
    const shell = upper.split("\n")[0]!;
    const scene = (end: string) => {
      // The curved wall's chord runs through both jambs. Only the straight wall n can take the opening.
      const wall =
        shape === "straight"
          ? `wall id=n exterior thickness 300 { (4000,150) (11000,150)${end} }`
          : `wall id=b exterior thickness 300 { (4000,150) arc (11000,150) radius 3500 cw${end} }\n    ${shell}`;
      return sceneOf(house(DOOR).replace(upper, upper.replace(shell, wall)));
    };
    const closed = scene(" close");
    // Preserve the source spans as well as the geometry.
    expect(closed).toEqual(scene(" ".repeat(" close".length)));
    expect(closed.levels[1]!.openings).toMatchObject([{ host: "n", source: { id: "front" }, sill: 0, head: 834615 }]);
    expect(rows(closed.meta.assumptions)).toEqual([]);
  });

  it("cuts a thinner wall flush outside or a run split at the door centre", () => {
    const upper = CORE("down");
    for (const [wall, y] of [
      [upper.replace("thickness 300", "thickness 200").replaceAll(",150)", ",100)"), 100000],
      [upper.replace("(4000,150)", "(4000,150) (9430,150)"), 150000],
      [upper.replace("(4000,150)", "(9430,150)").replace(" close", " (4000,150) close"), 150000],
    ] as const) {
      const scene = sceneOf(house(DOOR).replace(upper, wall));
      expect(rows(scene.meta.assumptions)).toEqual([]);
      expect(scene.levels[1]!.openings[0]).toMatchObject({ centre: [9430000, y], head: 834615 });
      const mesh = checked(scene);
      expect(span(mesh)).toEqual([1084615, 3184615]);
      expect(solid(mesh, "wall", 2600000, 9430000, y)).toBe(false);
      expect(solid(mesh, "wall", 2600000, 8924999, y)).toBe(true);
      expect(through(scene)).toBeLessThan(0);
    }
  });

  it.each([100, 200])("refuses a second wall behind a flush %i mm face in either order", (width) => {
    const upper = CORE("down");
    const outside = upper.split("\n")[0]!;
    const face = outside.replaceAll("thickness 300", `thickness ${width}`).replaceAll(",150)", `,${width / 2})`);
    const inner = "wall id=lin partition thickness 100 { (4000,250) (11000,250) }";
    for (const pair of [
      [face, inner],
      [inner, face],
    ]) {
      const scene = sceneOf(house(DOOR).replace(upper, upper.replace(outside, pair.join("\n    "))));
      expect(rows(scene.meta.assumptions)).toMatchObject([
        { id: "front", value: { reason: "another upper wall crosses the landing threshold" } },
      ]);
      expect(scene.levels[1]!.openings).toEqual([]);
      const mesh = checked(scene);
      expect(solid(mesh, "wall", 2600000, 9430000, 50000)).toBe(true);
      expect(solid(mesh, "wall", 2600000, 9430000, 250000)).toBe(true);
      expect(span(mesh)).toEqual([1084615, 2150000]);
      expect(through(scene, mesh)).toBeGreaterThanOrEqual(450);
    }
  });

  it.each([false, true])("uses an existing clear passage in the second leaf (inner first: %s)", (first) => {
    const upper = CORE("down");
    const outside = upper.split("\n")[0]!;
    const face = outside.replace("thickness 300", "thickness 200").replaceAll(",150)", ",100)");
    const inner = "wall id=lin partition thickness 100 { (4000,250) (11000,250) }";
    const pair = first ? [inner, face] : [face, inner];
    const src = house(DOOR).replace(upper, upper.replace(outside, pair.join("\n    ")));
    const scene = sceneOf(src.replace(WELL, `${WELL}\n    opening id=gap on lin at 5430 width 1010 head 1000`));
    expect(rows(scene.meta.assumptions)).toEqual([]);
    expect(scene.levels[1]!.openings.map((o) => o.host)).toEqual(["lin", "n"]);
    const mesh = checked(scene);
    expect(solid(mesh, "wall", 2600000, 9430000, 250000)).toBe(false);
    expect(solid(mesh, "wall", 3350001, 9430000, 250000)).toBe(true);
    expect(through(scene, mesh)).toBeLessThan(0);
  });

  it("reports a segment mismatch even when an upper wall is present", () => {
    const upper = CORE("down");
    for (const wall of [
      // One millimetre off flush, or an actual bend at the extra point.
      upper.replace("thickness 300", "thickness 200").replaceAll(",150)", ",101)"),
      upper.replace("(4000,150)", "(4000,150) (9430,151)"),
    ]) {
      const scene = sceneOf(house(DOOR).replace(upper, wall));
      expect(scene.levels[1]!.walls).toHaveLength(1);
      expect(rows(scene.meta.assumptions)).toMatchObject([
        { value: { reason: "could not cut both jambs in one aligned upper wall segment" } },
      ]);
      expect(solid(checked(scene), "wall", 2600000)).toBe(true);
    }
  });

  it("checks each landing reference against the door's own storey", () => {
    const scene = sceneOf(house(DOOR));
    const on = scene.levels[0]!.openings[0]!.on!;
    const path = (key: string) =>
      expect(validateScene3D(scene)).toContainEqual(
        expect.objectContaining({ path: `/levels/0/openings/0/on/${key}` }),
      );
    on.stair = "absent";
    path("stair");
    on.stair = "st6";
    for (const n of [0, -1, 2]) {
      on.landing = n;
      path("landing");
    }
    on.landing = 1;
    expect(validateScene3D(scene)).toEqual([]);
    scene.levels[0]!.stairs[0]!.dir = "down";
    path("stair");
    scene.levels[0]!.stairs = [];
    path("stair");
  });

  it("leaves the upper wall intact and reports a refused landing cut", () => {
    const divide = RoofCuts.prototype.divide;
    const exhausted = vi.spyOn(RoofCuts.prototype, "divide").mockImplementationOnce(function (
      this: RoofCuts,
      p,
      slots,
    ) {
      this.charge(this.left);
      return divide.call(this, p, slots);
    });
    try {
      const scene = sceneOf(house(DOOR));
      expect(exhausted).toHaveBeenCalled();
      expect(scene.levels[1]!.openings).toEqual([]);
      expect(scene.levels[1]!.walls[0]!.cuts).toEqual([]);
      expect(rows(scene.meta.assumptions)).toMatchObject([
        { id: "front", value: { reason: "exceeds the geometry budget" } },
      ]);
      expect(solid(checked(scene), "wall", 2600000)).toBe(true);
      expect(through(scene)).toBeGreaterThanOrEqual(450);
    } finally {
      exhausted.mockRestore();
    }
  }, 30_000);

  it.each(["window", "door"])("leaves a %s above separate, even if only part of its width overlaps", (kind) => {
    const at = (x: number) => house(DOOR).replace(WELL, `${kind} id=w on n at ${x} width 900\n    ${WELL}`);
    const scene = sceneOf(at(6300));
    expect(rows(scene.meta.assumptions)).toMatchObject([{ value: { reason: `opening above: ${kind} w` } }]);
    expect(scene.levels[1]!.openings.map((o) => o.id)).toEqual(["w"]);
    expect(solid(checked(scene), "wall", 2600000)).toBe(true);
    const clear = sceneOf(at(2000));
    expect(rows(clear.meta.assumptions)).toEqual([]);
    expect(clear.levels[1]!.openings).toHaveLength(2);
    expect(solid(checked(clear), "wall", 2600000)).toBe(false);
  });

  it("keeps a covering slab, and clears the row when two void cells cover the landing together", () => {
    const blocked = (scene: Scene3D) => scene.meta.assumptions.filter((a) => a.rule === "landing-door-slab-crosses");
    for (const src of [house(DOOR).replace(WELL, ""), house(DOOR).replace("2260x3260", "2259x3260")]) {
      const scene = sceneOf(src);
      expect(blocked(scene)).toHaveLength(1);
      expect(rows(scene.meta.assumptions)).toEqual([]);
      const mesh = checked(scene);
      expect(solid(mesh, "slab", 2250000)).toBe(true);
      expect(solid(mesh, "wall", 2600000)).toBe(false);
    }
    const clear = sceneOf(
      house(DOOR).replace(WELL, "void id=v at (8300,300) size 1000x3260\n    void id=q at (9300,300) size 1260x3260"),
    );
    expect(blocked(clear)).toEqual([]);
    expect(solid(checked(clear), "slab", 2250000)).toBe(false);
  });

  it("extends the threshold to a landing half a grid from the wall face", () => {
    const well = "void id=v at (8300,200) size 2300x3360";
    const src = house(DOOR)
      .replace("units mm", "units mm\n  grid 100")
      .replaceAll(",150)", ",0)")
      .replaceAll("(8300,300) size 2260x1700", "(8300,200) size 2300x1800")
      .replace(WELL, well);
    const scene = sceneOf(src);
    const mesh = checked(scene);
    expect(solid(mesh, "slab", 2250000, 9430000, 175000)).toBe(false);
    const liner = "wall id=lin partition thickness 100 { (9100,200) (9700,200) }";
    const blocked = sceneOf(src.replace(well, `${liner}\n    ${well}`));
    expect(blocked.levels[1]!.walls.map((w) => w.id)).toEqual(["n", "lin"]);
    expect(rows(blocked.meta.assumptions)).toMatchObject([
      { value: { reason: "another upper wall crosses the landing threshold" } },
    ]);
    // With grid 100 the jamb itself snaps to x = 8900. Probe either side of the boundary.
    const jamb = Math.min(...scene.levels[0]!.openings[0]!.jambs.map(([x]) => x));
    expect(jamb).toBe(8900000);
    expect(solid(mesh, "slab", 2250000, jamb - 1, 175000)).toBe(true);
    expect(solid(mesh, "slab", 2250000, jamb + 1, 175000)).toBe(false);
    expect(mesh.assumptions.some((a) => a.rule.startsWith("landing-door-"))).toBe(false);
    expect(through(scene)).toBeLessThan(-150);
  });

  it("keeps the crossing slab and blocks walking when a non-rectangular slab refuses the second void", () => {
    const above = CORE("down").replace("(4000,8000)", "(6000,8000) (6000,7000) (4000,7000)");
    const scene = sceneOf(
      house(DOOR)
        .replace(CORE("down"), above)
        .replace(WELL, "void id=v at (8300,300) size 1000x3260\n    void id=q at (9300,300) size 1260x3260"),
    );
    const mesh = checked(scene);
    expect(mesh.assumptions).toContainEqual(
      expect.objectContaining({ rule: "void-not-cut-non-rect", id: "q", value: "slab" }),
    );
    expect(solid(mesh, "slab", 2250000, 9430000, 400000)).toBe(true);
    expect(scene.meta.assumptions).toContainEqual(
      expect.objectContaining({ rule: "landing-door-slab-crosses", id: "front" }),
    );
    expect(through(scene)).toBeGreaterThanOrEqual(450);
  });

  it("cuts one accepted well in an L-shaped storey", () => {
    const above = CORE("down").replace("(4000,8000)", "(6000,8000) (6000,7000) (4000,7000)");
    const scene = sceneOf(house(DOOR).replace(CORE("down"), above));
    const mesh = checked(scene);
    expect(
      mesh.assumptions.filter((a) => a.rule === "void-not-cut-non-rect" || a.rule.startsWith("landing-door-")),
    ).toEqual([]);
    expect(solid(mesh, "slab", 2250000, 9430000, 400000)).toBe(false);
    expect(solid(mesh, "slab", 2250000)).toBe(false);
    expect(through(scene, mesh)).toBeLessThan(0);
  });

  it("still cuts a wall standing over the tall host when the well spans the wall band", () => {
    const scene = sceneOf(
      house(DOOR)
        .replace("thickness 300", "thickness 300 height 5150")
        .replace(WELL, "void id=v at (8300,0) size 2260x3560"),
    );
    expect(scene.levels[1]!.openings).toMatchObject([{ head: 834615 }]);
    expect(rows(scene.meta.assumptions)).toEqual([]);
    expect(solid(checked(scene), "wall", 2600000)).toBe(false);
    expect(through(scene)).toBeLessThan(0);
  });

  it("keeps an internal door blocked until the well also clears the far side", () => {
    const src = house(DOOR).replace(WELL, `room id=far at (8000,-3000) size 2800x3000\n    ${WELL}`);
    const scene = sceneOf(src);
    expect(scene.meta.assumptions).toContainEqual(
      expect.objectContaining({ rule: "landing-door-slab-crosses", id: "front" }),
    );
    const mesh = checked(scene);
    expect(solid(mesh, "slab", 2250000, 9430000, -50000)).toBe(true);
    expect(through(scene, mesh)).toBeGreaterThanOrEqual(450);
    const short = sceneOf(src.replace(WELL, "void id=v at (8300,-149) size 2260x3709"));
    expect(short.levels[0]!.openings[0]!.on?.slab).toBe(true);
    const clear = sceneOf(src.replace(WELL, "void id=v at (8300,-150) size 2260x3710"));
    expect(clear.levels[0]!.openings[0]!.on?.slab).toBeUndefined();
    expect(through(clear, checked(clear))).toBeLessThan(0);
  });

  it("keeps the walk closed when only the mesh refuses its threshold cut", () => {
    const scene = sceneOf(house(DOOR));
    const divide = RoofCuts.prototype.split;
    const exhausted = vi.spyOn(RoofCuts.prototype, "split").mockImplementationOnce(function (this: RoofCuts, p, slots) {
      this.charge(this.left);
      return divide.call(this, p, slots);
    });
    try {
      const mesh = checked(scene);
      expect(exhausted).toHaveBeenCalled();
      expect(mesh.assumptions).toContainEqual(
        expect.objectContaining({ rule: "landing-door-slab-crosses", kind: "slab" }),
      );
      expect(mesh.blockedLandings).toEqual({ "-1": true });
      expect(through(scene, JSON.parse(JSON.stringify(mesh)))).toBeGreaterThanOrEqual(450);
      const low = walkBuilding(scene.levels, 1600, mesh)[0]!;
      const landing = low.move(low.place(8800, 3700, 0, 0)!, 2600, 0);
      const groups = new Map(mesh.nodes.map((n) => [n.key, { g: new Group().add(new Object3D()) }]));
      expect(doorLeaves(mesh, scene.levels, groups).update(landing, true, true, 210).moving).toBe(false);
    } finally {
      exhausted.mockRestore();
    }
    expect(through(scene, checked(scene))).toBeLessThan(0);
  }, 30_000);

  it("pays for all the extra vertices before reading a long upper run", () => {
    const r = adaptPlan(offset(DOOR), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    const lower = r.scene.levels[0]!;
    const door = lower.openings[0]!;
    // Exercise the geometry allowance directly. Spread the charge over
    // many searches so the last ones have to refuse even a straight run.
    const segments = 8000;
    const count = Math.ceil(new RoofCuts().left / segments) + 1;
    lower.openings = Array.from({ length: count }, (_, i) => ({ ...door, id: `d${i}` }));
    const upstairs = r.storeys[1]!;
    const wall = {
      ...upstairs.ir.walls[0]!,
      closed: false,
      points: Array.from({ length: segments + 1 }, (_, x) => ({ x, y: -300 })),
    };
    const storeys = [r.storeys[0]!, { ...upstairs, ir: { ...upstairs.ir, walls: [wall] } }];
    const ledger: Assumption[] = [];
    const start = performance.now();
    openLandingDoors(r.scene.levels, storeys, ledger);
    console.info(`${count} doors, ${segments} segments: ${Math.round(performance.now() - start)} ms`);
    expect(ledger).toHaveLength(count);
    expect(ledger[0]!.value).toMatchObject({ reason: "could not cut both jambs in one aligned upper wall segment" });
    expect(ledger.at(-1)!.value).toMatchObject({ reason: "exceeds the geometry budget" });
    expect(r.scene.levels[1]!.openings).toEqual([]);
  }, 30_000);

  it("pays for the rest of the upper walls after the first one matches", () => {
    const upper = CORE("down");
    const r = adaptPlan(house(DOOR).replace(upper, upper.replace("thickness 300", "thickness 300 height 500")), {
      world: WORLD,
    });
    if (!r.ok) throw new Error(r.refusal.message);
    const [low, high] = r.scene.levels;
    const other = 1000;
    const count = Math.ceil(new RoofCuts().left / (4 * other));
    const door = low!.openings[0]!;
    low!.openings = Array.from({ length: count }, (_, i) => ({ ...door, id: `d${i}` }));
    const wall = high!.walls[0]!;
    const above = r.storeys[1]!;
    for (let i = 0; i < other; i++) {
      const y = 10000000 + i * 200000;
      const footprint = [slab.rectPolygon([4000000, y, 11000000, y + 100000])];
      high!.walls.push({ ...wall, id: `w${i}`, footprint, body: footprint });
    }
    const walls = Array.from(high!.walls, () => above.ir.walls[0]!);
    const storeys = [r.storeys[0]!, { ...above, ir: { ...above.ir, walls } }];
    const ledger: Assumption[] = [];
    const start = performance.now();
    openLandingDoors(r.scene.levels, storeys, ledger);
    console.info(`${count} doors, ${other} other walls: ${Math.round(performance.now() - start)} ms`);
    expect(ledger[0]!.value).toMatchObject({ reason: "the upper wall does not reach the head" });
    expect(ledger.at(-1)!.value).toMatchObject({ reason: "exceeds the geometry budget" });
    expect(high!.openings).toEqual([]);
  }, 30_000);

  it("charges for the far side across a slab cut into many pieces", () => {
    const upper = CORE("down");
    const r = adaptPlan(house(DOOR).replace(upper, upper.replace("thickness 300", "thickness 300 height 500")), {
      world: WORLD,
    });
    if (!r.ok) throw new Error(r.refusal.message);
    const [low, high] = r.scene.levels;
    // One thousand slots across the whole depth, all beside the stair.
    // Each search must see the clear well and also check the far face.
    const well = high!.voids[0]!;
    const door = low!.openings[0]!;
    const strips = 1000;
    high!.voids.push(
      ...Array.from({ length: strips }, (_, i) => ({
        ...well,
        id: `v${i}`,
        at: [4200000 + i * 3000, -1000000] as [number, number],
        size: { w: 1000, h: 12000000 },
      })),
    );
    const count = Math.ceil(new RoofCuts().left / (4 * strips));
    low!.openings = Array.from({ length: count }, (_, i) => ({ ...door, id: `d${i}` }));
    const ledger: Assumption[] = [];
    const start = performance.now();
    openLandingDoors(r.scene.levels, r.storeys, ledger);
    console.info(`${count} doors, ${strips} slab strips: ${Math.round(performance.now() - start)} ms`);
    expect(ledger[0]!.value).toMatchObject({ reason: "the upper wall does not reach the head" });
    expect(ledger.at(-1)!.value).toMatchObject({ reason: "exceeds the geometry budget" });
    expect(high!.openings).toEqual([]);
  }, 30_000);

  it("does not hang the last 50 mm of a lintel above a short lower wall", () => {
    const scene = sceneOf(house(`${DOOR} head 1200`).replace("thickness 300", "thickness 300 height 2300"));
    const mesh = checked(scene);
    expect(solid(mesh, "wall", 2299999)).toBe(true);
    expect(solid(mesh, "wall", 2300001)).toBe(false);
    expect(solid(mesh, "wall", 2350001)).toBe(true);
    expect(span(mesh)).toEqual([1084615, 2284615]);
    expect(solid(mesh, "slab", 2299999)).toBe(false);
    expect(solid(mesh, "slab", 2300001)).toBe(true);
    expect(solid(mesh, "slab", 2349999)).toBe(true);
  });

  it("counts the slab over a short door and the rest under one carried roof once", () => {
    const src = house(`${DOOR} head 1200`)
      .replace("thickness 300", "thickness 300 height 2300")
      .replace(DOOR + " head 1200", DOOR + " head 1200\n    roof overhang 500 wall n ridge x pitch 30 eaves 2150");
    const mesh = checked(sceneOf(src));
    const cuts = mesh.assumptions.filter((a) => a.rule === "slab-cut-under-carried-roof");
    const unbroken = checked(sceneOf(src.replace(DOOR + " head 1200", "")));
    const original = unbroken.assumptions.filter((a) => a.rule === "slab-cut-under-carried-roof");
    expect(original).toHaveLength(1);
    expect(cuts).toHaveLength(1);
    expect(cuts).toEqual(original);
  });

  it("leaves 290 mm of a thick slab over a door in a 2060 mm wall", () => {
    const src = house(`${DOOR} head 970`)
      .replace("thickness 300", "thickness 300 height 2060")
      .replace("height 2800", "height 2800 slab 300");
    const mesh = checked(sceneOf(src));
    expect(span(mesh)).toEqual([1084615, 2054615]);
    expect(solid(mesh, "wall", 2059999)).toBe(true);
    expect(solid(mesh, "wall", 2060001)).toBe(false);
    expect(solid(mesh, "slab", 2059999)).toBe(false);
    expect(solid(mesh, "slab", 2060001)).toBe(true);
    expect(solid(mesh, "slab", 2349999)).toBe(true);
    expect(solid(mesh, "slab", 2060001, 9430000, 400000)).toBe(false);
  });

  it("retains only the slab beside a void, including the finish over the short wall", () => {
    const upper = CORE("down");
    const src = house(`${DOOR} head 1200`)
      .replace("thickness 300", "thickness 300 height 2300")
      .replace(upper, upper.replace("(4150,300)", "(4150,150)"))
      .replace(WELL, `void id=s at (9000,0) size 300x300\n    ${WELL}`);
    const mesh = checked(sceneOf(src));
    expect(solid(mesh, "slab", 2300001, 9200000, 200000)).toBe(false);
    expect(solid(mesh, "slab", 2300001, 9430000, 200000)).toBe(true);
    expect(solid(mesh, "floor", 2352000, 9200000, 200000)).toBe(false);
    expect(solid(mesh, "floor", 2352000, 9430000, 200000)).toBe(true);
  });

  const strips = (count: number) =>
    Array.from({ length: count }, (_, i) => {
      const x = 8930000 + i * 10;
      return slab.rectPolygon([x, 10000, x + 6, 290000]);
    });

  it("builds every retained strip right up to the split allowance", () => {
    const scene = sceneOf(house(`${DOOR} head 1200`).replace("thickness 300", "thickness 300 height 2300"));
    // One slot and its four bounds, then per strip: visit, split input,
    // split corner pairs, retained part and its own corner pairs.
    const count = Math.floor((new RoofCuts().left - 1 - 4) / (1 + 5 + 8 ** 2 + 1 + 4 ** 2));
    const pieces = strips(count);
    // Start at the slab builder's output to isolate the threshold work
    // from the unrelated cost of subtracting thousands of narrow voids.
    const plan = slab.slabPlan;
    const fixture = vi.spyOn(slab, "slabPlan").mockImplementation((lv, ledger, pay) => {
      const result = plan(lv, ledger, pay);
      return lv.level === 0 && result ? { ...result, pieces } : result;
    });
    try {
      const start = performance.now();
      const mesh = buildMesh(scene);
      console.info(`${count} retained strips built: ${Math.round(performance.now() - start)} ms`);
      const layer = mesh.nodes.find((n) => n.level === 0 && n.kind === "slab");
      expect(layer?.shells).toHaveLength(count);
      expect(mesh.blockedLandings).toBeUndefined();
      expect(layer!.shells.every((s) => Math.min(...s.positions.filter((_, i) => i % 3 === 1)) === 2300000)).toBe(true);
    } finally {
      fixture.mockRestore();
    }
  }, 30_000);

  it("never commits a partial slab above a threshold when the last strips cannot be cut", () => {
    const scene = sceneOf(house(`${DOOR} head 1200`).replace("thickness 300", "thickness 300 height 2300"));
    const cuts = new RoofCuts();
    const clear = landingSlots(scene.levels, 1, cuts)!;
    // Each strip costs at least the squared corners of the split and of the retained rectangle.
    const count = Math.ceil(cuts.left / (8 ** 2 + 4 ** 2));
    const pieces = strips(count);
    const keep = vi.fn();
    const ledger: Assumption[] = [];
    const start = performance.now();
    expect(clear(pieces, ledger, keep)).toBe(pieces);
    console.info(`${count} threshold strips: ${Math.round(performance.now() - start)} ms`);
    expect(keep).not.toHaveBeenCalled();
    expect(cuts.refused).toBeGreaterThan(0);
    expect(ledger).toMatchObject([{ rule: "landing-door-slab-crosses" }]);
  }, 30_000);

  it("stops one leaf and frame at the underside of the next slab only where it is laid", () => {
    const top = CORE("down").split("\n")[0]!;
    const src =
      house(`${DOOR} head 4000`).slice(0, -1) +
      `  level 1 "OG" height 2800 slab 300 {
      ${top}
    }
}`;
    const scene = sceneOf(src);
    const mesh = checked(scene);
    expect(solid(mesh, "slab", 4850001)).toBe(true);
    expect(span(mesh)).toEqual([1084615, 4850000]);
    expect(span(mesh, "lining")).toEqual([1084615, 4850000]);
    expect(scene.levels[0]!.openings[0]!.on?.top).toBe(4850000);
    expect(mesh.assumptions).toContainEqual(expect.objectContaining({ rule: "head-at-slab-above" }));
    const free = sceneOf(src.replace(`      ${top}`, `      ${top}\n      void id=h at (8000,-1000) size 2500x3000`));
    expect(span(checked(free))).toEqual([1084615, 5084615]);
    const flush = sceneOf(src.replace("head 4000", "head 3765.385"));
    expect(span(checked(flush))).toEqual([1084615, 4850000]);
    expect(flush.meta.assumptions.some((a) => a.rule === "head-at-slab-above")).toBe(false);
    const notes = (plan: string) => {
      const sheet = drawView(plan, { kind: "elevation", side: "top" }, { world: WORLD });
      if (!sheet.ok) throw new Error(sheet.refusal.message);
      return sheet.notes.filter((n) => n.en.includes("openings cut short")).map((n) => n.en);
    };
    expect(notes(src)).toEqual([
      "Doors, windows and openings cut short or left out under a pitched roof or the slab above: 1.",
    ]);
    expect(notes(src.replace("head 4000", "head 3765.385"))).toEqual([]);
    const thinner = sceneOf(src.replace("slab 300", "slab 250"));
    expect(span(checked(thinner))).toEqual([1084615, 4900000]);
  });

  it("lets the door stand wholly in a projecting tall lower wall", () => {
    const scene = sceneOf(projecting(DOOR));
    expect(span(checked(scene))).toEqual([1084615, 3184615]);
    expect(scene.levels[1]!.openings).toEqual([]);
    expect(rows(scene.meta.assumptions)).toEqual([]);
    expect(through(scene)).toBeLessThan(0);
  });

  it("fills the tall wall all the way from the low door head to the authored top", () => {
    const scene = sceneOf(projecting(`${DOOR} head 1200`));
    const mesh = checked(scene);
    expect(span(mesh)).toEqual([1084615, 2284615]);
    expect(solid(mesh, "wall", 2284616)).toBe(true);
    expect(solid(mesh, "wall", 2350001)).toBe(true);
    expect(solid(mesh, "wall", 5149999)).toBe(true);
    expect(rows(scene.meta.assumptions)).toEqual([]);
  });

  it.each([1200, 1265.385, 1265.386, 2010])(
    "cuts only as far as head %i, including the exact storey boundary",
    (height) => {
      const scene = sceneOf(house(`${DOOR} head ${height}`));
      const mesh = checked(scene);
      const head = 1084615 + Math.round(height * 1000);
      expect(span(mesh)).toEqual([1084615, head]);
      expect(scene.levels[1]!.openings.map((o) => o.head)).toEqual(head > 2350000 ? [head - 2350000] : []);
      expect(solid(mesh, "wall", head - 1)).toBe(false);
      expect(solid(mesh, "wall", head + 1)).toBe(true);
    },
  );

  it("keeps the return at a corner when a jamb is flush with the landing and wall face", () => {
    const scene = sceneOf(house(DOOR.replace("5430", "6345")).replaceAll("2260", "2550"));
    const mesh = checked(scene);
    expect(span(mesh)).toEqual([1084615, 3184615]);
    expect(solid(mesh, "wall", 2600000, 10849999)).toBe(false);
    expect(solid(mesh, "wall", 2600000, 10850001)).toBe(true);
  });

  it("clears a finish reaching the centreline and the thicker upper wall band", () => {
    const above = CORE("down").replace("thickness 300", "thickness 400").replace("(4150,300)", "(4150,150)");
    const mesh = checked(sceneOf(house(DOOR).replace(CORE("down"), above)));
    expect(solid(mesh, "floor", 2352000, 9430000, 200000)).toBe(false);
    expect(solid(mesh, "slab", 2250000, 9430000, -25000)).toBe(false);
    expect(solid(mesh, "wall", 2600000, 9430000, -25000)).toBe(false);
  });

  it("uses each numbered landing once for two openings in the same wall", () => {
    const wall = "wall id=n exterior thickness 200 { (-500,900) (4000,900) }";
    const scene = sceneOf(`plan "Two" {
      units mm
      level 1 "Lower" height 3000 {
        ${wall}
        stair id=s dir up width 1000 {
          flight at (0,2000) size 1000x1400
          landing at (0,1000) size 1000x1000
          flight at (1000,1000) size 1400x1000
          landing at (2400,1000) size 1000x1000
          flight at (2400,2000) size 1000x1400
        }
        door id=a at (500,900) width 900 on s.landing 1
        door id=b at (2900,900) width 900 on s.landing 2
      }
      level 2 "Upper" height 3000 {
        ${wall}
      }
    }`);
    expect(scene.levels[1]!.openings.map((o) => o.head)).toEqual([100000, 1100000]);
    expect(checked(scene).nodes.filter((n) => n.kind === "door" && !n.part)).toHaveLength(2);
  });

  it("keeps the leaf and lining under a low roof at the upper lintel", () => {
    const roof = "roof overhang 500 wall n ridge x pitch 30 eaves 650";
    const scene = sceneOf(house(DOOR).replace(WELL, `${WELL}\n    ${roof}`));
    const mesh = checked(scene);
    const top = mesh.assumptions.find((a) => a.rule === "head-at-roof" && a.id === scene.levels[1]!.openings[0]!.id)!;
    const built = 2350000 + (top.value as number) * 1000;
    expect(built).toBeLessThan(3184615);
    expect(span(mesh)).toEqual([1084615, built]);
    expect(span(mesh, "lining")).toEqual([1084615, built]);
  });

  it.each(["mirror x", "rotate 90", "rotate 270 mirror y"])(
    "follows the placed stair and the closing wall on %s",
    (how) => {
      const wall = CORE("down").split("\n")[0]!;
      const above = CORE("down").replace(
        wall,
        "wall id=other exterior thickness 300 { (11000,150) (11000,8000) (4000,8000) (4000,150) close }",
      );
      const scene = sceneOf(`plan "Placed" {
      units mm
      component kg() {
        ${CORE("up")}
        ${DOOR}
      }
      component eg() {
        ${above}
        ${WELL}
      }
      level -1 "KG" height 2350 {
        place kg() as west at (20000,20000) ${how}
      }
      level 0 "EG" height 2800 {
        place eg() as east at (20000,20000) ${how}
      }
    }`);
      const door = scene.levels[0]!.openings[0]!;
      expect(door.on?.stair).toBe("west.st6");
      expect(scene.levels[1]!.openings).toMatchObject([{ centre: door.centre, host: "east.other", head: 834615 }]);
      const mesh = checked(scene);
      expect(span(mesh)).toEqual([1084615, 3184615]);
      const [x, z] = door.centre;
      expect(solid(mesh, "wall", 2600000, x, z)).toBe(false);
      expect(solid(mesh, "wall", 3200000, x, z)).toBe(true);
    },
  );

  it("opens a reversed, unclosed wall above a middle storey, without continuing into a third wall", () => {
    const wall = CORE("down").split("\n")[0]!;
    const src = house(DOOR)
      .replace(CORE("down"), CORE("down").replace(wall, "wall id=b exterior thickness 300 { (11000,150) (4000,150) }"))
      .replace("level -1", `level -2 "Cellar" height 3000 { ${wall} }\n  level -1`);
    const scene = sceneOf(src);
    expect(scene.levels.map((l) => l.openings.length)).toEqual([0, 1, 1]);
    expect(span(checked(scene))).toEqual([4084615, 6184615]);
  });
});

describe("walking through the threshold", () => {
  it("walks up, across the landing, beyond the outer face and back, but never across either floor there", () => {
    const scene = sceneOf(house(DOOR));
    const [low, high] = walkBuilding(scene.levels);
    const start = low!.place(8800, 3700, 0, 0)!;
    const turn = low!.move(start, 2600, 0);
    const landing = low!.move(turn, 0, 630);
    const out = low!.move(landing, 1200, 0);
    expect(out.position[2]).toBeCloseTo(-100);
    expect(out.position[1]).toBeCloseTo(2684.615);
    expect(low!.resume(out)?.stair).toEqual({ id: "st6", from: -1, to: 0 });
    expect(low!.move(out, -1200, 0).position[2]).toBeCloseTo(1100);
    expect(low!.move(turn, 1200, 0).position[2]).toBeGreaterThanOrEqual(450);
    expect(low!.place(9430, 150, 0, 0)).toBeUndefined();
    expect(high!.place(9430, 150, 0, 0)).toBeUndefined();
  });

  it("does not swing a refused landing door open on approach", () => {
    for (const [src, opens] of [
      [offset(DOOR), false],
      [house(DOOR), true],
    ] as const) {
      const scene = sceneOf(src);
      const mesh = checked(scene);
      const groups = new Map(mesh.nodes.map((n) => [n.key, { g: new Group().add(new Object3D()) }]));
      const controls = doorLeaves(mesh, scene.levels, groups);
      const low = walkBuilding(scene.levels, 1600, mesh)[0]!;
      const turn = low.move(low.place(8800, 3700, 0, 0)!, 2600, 0);
      expect(turn.stair).toBeDefined();
      expect(controls.update(turn, true, true, 210).moving).toBe(opens);
    }
  });

  it("leaves a high turn passable underneath, and only opens the leaf for the climb", () => {
    // At 6/13 of 4700, less 250 of stair structure, there is only 1919 mm.
    const short = walkBuilding(sceneOf(house(DOOR, 4700)).levels)[0]!;
    expect(short.place(8200, 1000, 0, 0)).toBeUndefined();
    // At 10/16 of 3700 there is 2062.5 mm below, and the eye on the landing
    // is nearer the upper storey. The opening still belongs to the lower one.
    const scene = sceneOf(
      house(DOOR, 3700)
        .replaceAll("1000x1300", "1000x2500")
        .replaceAll("1000x1560", "1000x1300")
        .replace("2260x3260", "2260x4200"),
    );

    const low = walkBuilding(scene.levels)[0]!;
    const under = low.place(8100, 1000, 0, 0)!;
    const across = low.move(under, 0, 2550);
    expect(across.position).toEqual([10650, 1600, 1000]);
    expect(across.stair).toBeUndefined();
    expect(low.move(across, 1000, 0).position[2]).toBeGreaterThanOrEqual(450);
    const mesh = checked(scene);
    const groups = new Map(mesh.nodes.map((n) => [n.key, { g: new Group().add(new Object3D()) }]));
    const controls = doorLeaves(mesh, scene.levels, groups);
    expect(controls.update(across, true, true, 210).moving).toBe(false);
    const climbing = low.move(low.place(8800, 4900, 0, 0)!, 3800, 0);
    expect(climbing.level).toBe(0);
    const out = low.move(low.move(climbing, 0, 630), 1200, 0);
    expect(out.position[2]).toBeCloseTo(-100);
    expect(out.position[1]).toBe(3912.5);
    expect(controls.update(climbing, true, true, 210).moving).toBe(true);
  });
});

// Design §3.5 (RM9.482). Read the solids already cut by the adapter and the slab
// builder, including the part of the threshold between the void and the outside.
describe("a section and an elevation through the landing door", () => {
  const front = house(DOOR).replaceAll(
    "datum level 0",
    "datum level 0\n  site { ground -1350 }\n  section A (9430,-1000)->(9430,9000) look east",
  );
  const sill = 1_084_615;
  const floor = 2_350_000;
  const head = 3_184_615;
  const section = { kind: "section", look: "right", at: 9430000 } as const;
  const north = { kind: "elevation", look: "down" } as const;

  it("cuts wall, then one door, then wall without a slab or a line at either slab face", () => {
    const view = sectionView(collectMesh(sceneOf(front)), section);
    const across = (z: number) =>
      view.bands.find((b) => b.z0 <= z && z < b.z1)?.cells.find((c) => c.u0 < 150000 && c.u1 > 150000);
    expect(sill - floor).toBe(-1265385);
    expect(head - floor).toBe(834615);
    expect(across(sill - 1)).toMatchObject({ key: "L-1/wall:n", cut: true });
    for (const z of [sill, floor - 200000, floor - 1, floor, head - 1]) {
      expect(across(z)).toMatchObject({ key: "L-1/door:front", cls: "secondary", cut: true });
    }
    expect(across(head)).toMatchObject({ key: "L0/wall:n", cut: true });
    const through = view.lines.filter((l) => l.u0 < 150000 && l.u1 > 150000 && l.z0 >= sill && l.z0 <= head);
    expect(through.map((l) => l.z0)).toEqual([sill, head]);
    expect(drawView(front, { kind: "section", at: "A" }, { world: WORLD }).ok).toBe(true);
  });

  it("shows one leaf and lining above the street without a storey line across the door", () => {
    const view = sectionView(collectMesh(sceneOf(front)), north);
    const middle = view.bands.flatMap((b) =>
      b.cells.filter((c) => c.u0 < -9430000 && c.u1 > -9430000 && b.z0 >= sill && b.z1 <= head),
    );
    expect(new Set(middle.map((c) => c.key))).toEqual(new Set(["L-1/door:front", "L-1/door:front:lining"]));
    expect(
      view.lines.filter(
        (l) => l.u0 < -8925000 && l.u1 > -9935000 && l.z0 === l.z1 && (l.z0 === floor || l.z0 === floor - 200000),
      ),
    ).toEqual([]);
    const sheet = drawView(front, { kind: "elevation", side: "top" }, { world: WORLD });
    if (!sheet.ok) throw new Error(sheet.refusal.message);
    expect(sheet.svg).toContain("±0.000 EG");
    expect(sheet.notes.some((n) => n.en.includes("drawn too low"))).toBe(false);
  });

  it.each([
    { name: "no well", well: "", blocked: true },
    { name: "a 1 mm strip of slab", well: WELL.replaceAll("2260x3260", "2259x3260"), blocked: true },
    { name: "one full well", well: WELL, blocked: false },
    {
      name: "two adjacent voids",
      well: "void id=v at (8300,300) size 1000x3260\n    void id=q at (9300,300) size 1260x3260",
      blocked: false,
    },
  ])("shows the actual slab and its warning in section A with $name", ({ well, blocked }) => {
    const src = front.replaceAll(WELL, well);
    const v = sectionView(collectMesh(sceneOf(src)), section);
    const band = v.bands.find((b) => b.z0 <= floor - 1 && floor - 1 < b.z1)!;
    const cell = band.cells.find((c) => c.u0 < 150000 && c.u1 > 150000);
    expect(cell?.key).toBe(blocked ? "L0/slab:slab" : "L-1/door:front");
    expect(v.assumptions.some((a) => a.rule === "landing-door-slab-crosses")).toBe(blocked);
  });
});
