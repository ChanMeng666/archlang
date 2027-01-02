/**
 * The sectional panel of a `garage` door that writes `lift` (card RM9.340, design
 * `docs/plans/product-roadmap/design/sectional-door-lift.md`): the closed panel in its sections, the path they take
 * and the three open positions. Every expected coordinate is worked out by hand from the plan beside it, in mm, and
 * the open positions are read off the built shells, moved.
 */
import { Group, Mesh, type Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, buildScene3D, type Mesh3D, type Scene3D, validateScene3D } from "../src/index.js";
import { intoRoom, liftPoses, liftSections, MAX_LIFT_SECTIONS } from "../src/mesh/door-lift.js";
import { checkScene, checkShells, replayPayload, writeGlb } from "../src/node.js";
import { replayGeometry } from "../src/replay/batches.js";
import { addLeaves, doorLeaves, leafRuns } from "../src/replay/leaves.js";
import { sha256 } from "../../../test/helpers/digest.js";
import { EXAMPLE_FILES, EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";
import { PIN_GENERATOR } from "./pins.js";

/** 5550 x 9000 outside, walls 240, so the inner faces are at 240 and 8760. The door is x 1025 to 4525. */
const hall = (clauses: string): string => `plan "Lift" {
  units mm
  height 8000
  wall id=shell exterior thickness 240 { (120,120) (5430,120) (5430,8880) (120,8880) close }
  room id=g at (120,120) size 5310x8760 label "Hall"
  door garage id=gate at (2775,120) width 3500 wall shell ${clauses}
}
`;

/** The hall as a component, placed. */
const placed = (how: string, clauses = "lift high 1200 head 3500"): string => `plan "P" {
  units mm
  height 8000
  component hall() {
    wall id=shell exterior thickness 240 { (120,120) (5430,120) (5430,8880) (120,8880) close }
    room id=g at (120,120) size 5310x8760 label "Hall"
    door garage id=gate at (2775,120) width 3500 wall shell ${clauses}
  }
  place hall() as p at (20000,20000) ${how}
}
`;
/** The hall's walls turned about the origin onto a 3-4-5 slope: (u,v) at (0.8u - 0.6v, 0.6u + 0.8v). */
const slanted = (clauses: string): string => `plan "S" {
  units mm
  height 8000
  wall id=shell exterior thickness 240 { (24,168) (4272,3354) (-984,10362) (-5232,7176) close }
  door garage id=gate at (2148,1761) width 3500 wall shell ${clauses}
}
`;
/** The id of a plan's one door. */
function doorId(src: string): string {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(JSON.stringify(r.refusal));
  return r.scene.levels[0]!.openings[0]!.id;
}

function built(source: string, id = "gate") {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${JSON.stringify(r.refusal.diagnostics)}`);
  const mesh = buildMesh(r.scene);
  const level = r.scene.levels.find((l) => l.openings.some((o) => o.id === id))!;
  const o = level.openings.find((x) => x.id === id)!;
  const wall = level.walls.find((w) => w.id === o.host)!;
  const node = mesh.nodes.find((n) => n.kind === "door" && n.id === id && !n.part)!;
  return { r, scene: r.scene, mesh, level, o, wall, node };
}

type Point = [x: number, y: number, z: number];
/** Smallest and largest plan x, plan y and height, mm. */
const box = (ps: Point[]): number[][] =>
  [0, 1, 2].map((k) => [Math.min(...ps.map((p) => p[k]!)), Math.max(...ps.map((p) => p[k]!))]);

/** Every section's corners (plan x, plan y, height, mm) with the door open by `t`: the built shells, turned and moved. */
function sectionsAt({ level, o, wall, node }: ReturnType<typeof built>, t: number): Point[][] {
  const poses = liftPoses(o, liftSections(o)!, wall.thickness, t);
  const [nx, ny] = intoRoom(o);
  const [jx, jy] = o.jambs[0];
  const base = level.elevation + o.sill;
  return node.shells.map(({ positions }, i) => {
    const pose = poses[i]!;
    const foot = liftSections(o)![i]![0];
    return Array.from({ length: positions.length / 3 }, (_, k): Point => {
      const [x, y, z] = [positions[3 * k]!, positions[3 * k + 2]!, positions[3 * k + 1]!];
      const across = (x - jx) * nx + (y - jy) * ny;
      // From the foot of the street face, 20 mm outside the wall's centreline: turned, then set down at the pose.
      const [a, h] = [across + 20_000, (z - base - foot) * pose.share];
      const [c, s] = [Math.cos(pose.tilt), Math.sin(pose.tilt)];
      const into = pose.into + a * c + h * s;
      return [
        (x + (into - across) * nx) / 1000,
        (y + (into - across) * ny) / 1000,
        (base + pose.up + h * c - a * s) / 1000,
      ];
    });
  });
}

const near = (got: number[][], want: number[][]): void => {
  for (const [k, range] of want.entries())
    for (const [j, v] of range.entries()) expect(got[k]![j], `axis ${k}, end ${j}`).toBeCloseTo(v, 1);
};

/** Every door panel's shells joined: its box, whatever the number of sections. */
const boxOf = (node: Mesh3D["nodes"][number]) =>
  box(
    node.shells.flatMap(({ positions: p }) =>
      Array.from(
        { length: p.length / 3 },
        (_, k): Point => [p[3 * k]! / 1000, p[3 * k + 2]! / 1000, p[3 * k + 1]! / 1000],
      ),
    ),
  );

describe("the closed panel", () => {
  it.each([
    // 3500 mm in 7 sections of 500.
    ["lift standard head 3500", [0, 500, 1000, 1500, 2000, 2500, 3000, 3500]],
    // 1200 in 2 up to the turn, and 2300 in 5 of 460 past it.
    ["lift high 1200 head 3500", [0, 600, 1200, 1660, 2120, 2580, 3040, 3500]],
    ["lift vertical head 3500", [0, 500, 1000, 1500, 2000, 2500, 3000, 3500]],
    // A turn 100 mm over the foot still has its joint.
    ["lift high 100 head 1000", [0, 100, 550, 1000]],
    // No written head: the storey's default of 2100, in 4.
    ["lift vertical", [0, 525, 1050, 1575, 2100]],
  ])("%s", (clauses, joints) => {
    const b = built(hall(clauses));
    expect(liftSections(b.o)!.map((s) => s.map((v) => v / 1000))).toEqual(
      joints.slice(1).map((top, i) => [joints[i], top]),
    );
    expect(
      b.node.shells.map(
        (s) =>
          box([...Array(s.positions.length / 3).keys()].map((k): Point => [0, 0, s.positions[3 * k + 1]! / 1000]))[2],
      ),
    ).toEqual(joints.slice(1).map((top, i) => [joints[i], top]));
    // Closed, it stands where the panel of a door without the clause stands.
    near(sectionsAt(b, 0).length ? box(sectionsAt(b, 0).flat()) : [], [
      [1025, 4525],
      [100, 140],
      [0, joints.at(-1)!],
    ]);
    const plain = built(hall(clauses.replace(/lift (standard|high \d+|vertical)/, "")));
    expect(boxOf(b.node)).toEqual(boxOf(plain.node));
    expect(b.node.extras).toEqual(plain.node.extras);
    expect(b.mesh.assumptions.filter((a) => a.rule === "door-lift-sections")).toEqual([
      expect.objectContaining({ id: "gate", value: joints.length - 1, provenance: "default" }),
    ]);
    expect(validateScene3D(b.scene)).toEqual([]);
    expect(checkShells(b.mesh).ok).toBe(true);
    expect(checkScene(b.scene).ok).toBe(true);
    // Nothing but the panel is built differently.
    const rest = (m: Mesh3D) => m.nodes.filter((n) => n.key !== b.node.key);
    expect(rest(b.mesh)).toEqual(rest(plain.mesh));
    // `--doors plan` keeps it closed, in the same sections.
    expect(buildMesh(b.scene, { doors: "plan" }).nodes.find((n) => n.key === b.node.key)!.shells).toEqual(
      b.node.shells,
    );
  });

  it("is no higher than a lower wall lets it be", () => {
    // The core refuses a head over its wall; a roof can still end the wall lower, and a scene can say so.
    const full = built(hall("lift high 1200 head 3500"));
    const scene = structuredClone(full.scene) as Scene3D;
    for (const w of scene.levels[0]!.walls) w.height = 3_000_000;
    const b = { ...full, node: buildMesh(scene).nodes.find((n) => n.key === full.node.key)! };
    expect(boxOf(b.node)[2]).toEqual([0, 3000]);
    // The five sections past 1200 end at 1660, 2120, 2580, 3040 and 3500: the fourth stops at 3000, the fifth is gone.
    expect(b.node.shells).toHaveLength(6);
    expect(sectionsAt(b, 1)).toHaveLength(6);
  });

  it("has a bounded number of sections, whatever its height", () => {
    const um = 1000;
    const door = (head: number, rises: number) => ({ sill: 0, head, lift: { rises, depth: head - rises } });
    // The range a plan's lengths may have is 10^9 mm.
    const high = liftSections(door(1e9 * um, 4e8 * um))!;
    expect(high).toHaveLength(2 * MAX_LIFT_SECTIONS);
    expect([high[0]![0], high.at(-1)![1]]).toEqual([0, 1e9 * um]);
    for (const [i, s] of high.slice(1).entries()) expect(s[0]).toBe(high[i]![1]);
    expect(liftSections(door(1, 0))).toEqual([[0, 1]]);
    expect(liftSections({ sill: 0, head: 2100 * um })).toBeNull();
  });
});

describe("the open panel", () => {
  /** Each leg of the open panel, by hand: plan x, plan y, height. The panel is 40 mm thick, its street face on the path. */
  it("`standard` lies level at 3500, from the wall's inner face 3500 into the room", () => {
    const at = sectionsAt(built(hall("lift standard head 3500")), 1);
    near(box(at.flat()), [
      [1025, 4525],
      [240, 3740],
      [3460, 3500],
    ]);
    for (const [i, s] of at.entries())
      near(box(s), [
        [1025, 4525],
        [240 + 500 * i, 740 + 500 * i],
        [3460, 3500],
      ]);
  });

  it("`high 1200` stands from 3500 to 4700 on the wall, and lies level there for 2300", () => {
    const at = sectionsAt(built(hall("lift high 1200 head 3500")), 1);
    near(box(at.slice(0, 2).flat()), [
      [1025, 4525],
      [240, 280],
      [3500, 4700],
    ]);
    near(box(at.slice(2).flat()), [
      [1025, 4525],
      [240, 2540],
      [4660, 4700],
    ]);
  });

  it("`vertical` stands from 3500 to 7000 on the wall, and goes nowhere into the room", () => {
    near(box(sectionsAt(built(hall("lift vertical head 3500")), 1).flat()), [
      [1025, 4525],
      [240, 280],
      [3500, 7000],
    ]);
  });

  it("goes into the room from every side, turned, mirrored and with the wall written either way round", () => {
    // The hall's own door in each frame: the inner face and the panel's end across the wall, by hand.
    const reversed = hall("lift high 1200 head 3500").replace(
      "(120,120) (5430,120) (5430,8880) (120,8880)",
      "(120,120) (120,8880) (5430,8880) (5430,120)",
    );
    const legs = (src: string) => {
      const at = sectionsAt(built(src, doorId(src)), 1);
      return { up: box(at.slice(0, 2).flat()), level: box(at.slice(2).flat()) };
    };
    const flat = legs(reversed);
    near(flat.up, [
      [1025, 4525],
      [240, 280],
      [3500, 4700],
    ]);
    near(flat.level, [
      [1025, 4525],
      [240, 2540],
      [4660, 4700],
    ]);
    // The room's floor holds the level leg in every frame: it is 2300 deep from the inner face of the door's own wall.
    for (const how of ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"]) {
      const src = placed(how);
      const { up, level } = legs(src);
      const [x, y] = adaptedRoom(src);
      const across = up[0]![1]! - up[0]![0]! < 100 ? 0 : 1;
      expect(level[across]![1]! - level[across]![0]!, how).toBeCloseTo(2300, 1);
      expect(level[1 - across]![1]! - level[1 - across]![0]!, how).toBeCloseTo(3500, 1);
      // The room is drawn to the walls' centrelines, 120 mm outside their inner faces.
      const room = [x, y][across]!;
      const [lo, hi] = [level[across]![0]! - room[0]!, room[1]! - level[across]![1]!];
      expect(Math.min(lo, hi), how).toBeCloseTo(120, 1);
      expect(Math.max(lo, hi), how).toBeCloseTo(8760 - 120 - 2300, 1);
      expect(
        [up[2], level[2]].flat().map((v) => Math.round(v!)),
        how,
      ).toEqual([3500, 4700, 4660, 4700]);
    }
  });

  it("stands on its own storey, at that storey's level", () => {
    const src = `plan "Two" {
  units mm
  level 1 height 5000 {
    wall id=a exterior thickness 240 { (120,120) (5430,120) (5430,8880) (120,8880) close }
    room id=r at (120,120) size 5310x8760 label "Below"
  }
  level 2 height 6000 {
    wall id=shell exterior thickness 240 { (120,120) (5430,120) (5430,8880) (120,8880) close }
    room id=g at (120,120) size 5310x8760 label "Hall"
    door garage id=gate at (2775,120) width 3500 wall shell lift standard head 3500
  }
}
`;
    const b = built(src);
    expect(b.level.elevation).toBe(5_000_000);
    near(box(sectionsAt(b, 1).flat()), [
      [1025, 4525],
      [240, 3740],
      [8460, 8500],
    ]);
  });
});

/** The first room's plan box, mm. */
function adaptedRoom(src: string): number[][] {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(r.refusal.message);
  return box(r.scene.levels[0]!.floors[0]!.polygon.outer.map(([x, y]): Point => [x / 1000, y / 1000, 0])).slice(0, 2);
}

describe("the way there", () => {
  it.each([
    "lift standard head 3500",
    "lift high 1200 head 3500",
    "lift high 100 head 1000",
    "lift vertical head 3500",
  ])("%s: the panel stays in one piece, out of the wall over the door and no higher than its turn", (clauses) => {
    const b = built(hall(clauses));
    const { o, wall } = b;
    const sections = liftSections(o)!;
    const turn = o.head + o.lift!.rises;
    let tilted = 0;
    // In by half the wall and half the leaf, then the panel's height along the path.
    const whole = 140_000 + o.head;
    for (let k = 0; k <= 400; k++) {
      const poses = liftPoses(o, sections, wall.thickness, k / 400);
      const top = (i: number): number[] => {
        const [p, length] = [poses[i]!, (sections[i]![1] - sections[i]![0]) * poses[i]!.share];
        return [p.into + length * Math.sin(p.tilt), p.up + length * Math.cos(p.tilt)];
      };
      for (const [i, p] of poses.entries()) {
        // Even: every joint is as far along the path as the door is open, so none jumps ahead or waits.
        const along = p.into + 20_000 + p.up - sections[i]![0];
        expect(along).toBeCloseTo((whole * k) / 400, 3);
        // Drawn whole, but for the section across the turn: its two ends are never nearer than √½ of it.
        if (p.tilt === 0 || p.tilt === Math.PI / 2) expect(p.share).toBe(1);
        else expect(p.share).toBeGreaterThanOrEqual(Math.SQRT1_2 - 1e-9);
        expect(p.share).toBeLessThanOrEqual(1);
        if (i > 0) {
          expect(p.into).toBeCloseTo(top(i - 1)[0]!, 3);
          expect(p.up).toBeCloseTo(top(i - 1)[1]!, 3);
        }
        expect(top(i)[1]).toBeLessThanOrEqual(turn + 1e-3);
        // Over the head there is wall: a section reaches there only once it is off the wall's inner face.
        if (top(i)[1]! > o.head + 1e-3) expect(p.into).toBeGreaterThanOrEqual(wall.thickness / 2 - 1e-3);
      }
      const bent = poses.filter((p) => p.tilt > 1e-6 && p.tilt < Math.PI / 2 - 1e-6).length;
      expect(bent).toBeLessThanOrEqual(1);
      tilted += bent;
    }
    expect(tilted > 0).toBe(!clauses.includes("vertical"));
    const ends = [0, 1].map((t) => liftPoses(o, sections, wall.thickness, t));
    expect(ends[0]!.map((p) => [p.into, p.up, p.tilt])).toEqual(sections.map(([foot]) => [-20_000, foot, 0]));
    for (const p of ends[1]!) expect([0, Math.PI / 2]).toContain(p.tilt);
    // A share outside 0 to 1 is the nearer end.
    expect([-1, 2].map((t) => liftPoses(o, sections, wall.thickness, t))).toEqual(ends);
  });
});

/**
 * The preview's own objects, by the code `mount.ts` draws them with: the payload's runs, one object a leaf
 * (`addLeaves`), its geometry from `replayGeometry`, in a group at the panel's foot; and the controls.
 */
function preview(mesh: Mesh3D, scene: Scene3D, storeys: ReturnType<typeof built>["r"]["storeys"]) {
  const drawn = new Map(
    replayPayload(mesh, {
      title: "L",
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>',
    }).nodes.map((n) => [n.key, n]),
  );
  const groups = new Map(
    mesh.nodes.map((n) => {
      const g = new Group();
      const node = drawn.get(n.key);
      if (node && (n.kind === "door" || n.kind === "window")) {
        const add = (run: number[]) => void g.add(new Mesh(replayGeometry(node.positions, run, 0)));
        const runs = leafRuns(n);
        if (runs) addLeaves(g, node.indices, runs, add);
        else add(node.indices);
      }
      return [n.key, { g }] as const;
    }),
  );
  return { groups, controls: doorLeaves(mesh, scene.levels, groups, storeys) };
}
/** An object's own vertices, mm (plan x, plan y, height), where it stands. */
function vertices(obj: Object3D): Point[] {
  obj.updateMatrix();
  const at = (obj as Mesh).geometry.getAttribute("position");
  return Array.from({ length: at.count }, (_, k): Point => {
    const v = new Vector3().fromBufferAttribute(at, k).applyMatrix4(obj.matrix);
    return [v.x, v.z, v.y];
  });
}
/** The same corners, whatever their order and however often each is drawn. */
function sameCorners(got: Point[], want: Point[], what: string): void {
  const far = (from: Point[], to: Point[]) =>
    Math.max(...from.map((p) => Math.min(...to.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))));
  expect(far(got, want), what).toBeLessThan(0.05);
  expect(far(want, got), what).toBeLessThan(0.05);
}
/** Nobody walks: the doors follow a click, for `ms` of the opening's 420. */
const step = (controls: ReturnType<typeof preview>["controls"], ms: number) =>
  controls.update(undefined, false, true, ms);

describe("the preview", () => {
  const REVERSED = [
    "(120,120) (5430,120) (5430,8880) (120,8880)",
    "(120,120) (120,8880) (5430,8880) (5430,120)",
  ] as const;
  /** The same door on walls that run every way: the hinge and the way in are the door's own. */
  const FRAMES: Record<string, (clauses: string) => string> = {
    "as written": hall,
    "the wall written the other way round": (c) => hall(c).replace(...REVERSED),
    "rotate 90": (c) => placed("rotate 90", c),
    "rotate 180": (c) => placed("rotate 180", c),
    "rotate 270": (c) => placed("rotate 270", c),
    "mirror x": (c) => placed("mirror x", c),
    "mirror y": (c) => placed("mirror y", c),
    "a slanted wall": slanted,
  };
  it.each(
    Object.keys(FRAMES).flatMap((f) =>
      ["lift standard head 3500", "lift high 1200 head 3500", "lift vertical head 3500"].map((c) => [c, f] as const),
    ),
  )("%s, %s: a click sends every section along the path, and another brings it back", (clauses, frame) => {
    const src = FRAMES[frame]!(clauses);
    const b = built(src, doorId(src));
    const { groups, controls } = preview(b.mesh, b.scene, b.r.storeys);
    const parts = groups.get(b.node.key)!.g.children;
    expect(parts).toHaveLength(b.node.shells.length);
    expect(controls.toggle(b.node.key)).toBe(`${b.o.id} · Open`);
    // Half the time is half the way (3t² − 2t³ at ½), and the rest of it the rest.
    for (const [ms, t, moving] of [
      [210, 0.5, true],
      [210, 1, false],
    ] as const) {
      expect(step(controls, ms).moving).toBe(moving);
      const want = sectionsAt(b, t);
      for (const [i, part] of parts.entries()) sameCorners(vertices(part), want[i]!, `section ${i} at ${t}`);
    }
    // With motion reduced the preview steps by 2000 ms (`presentation.ts`): closed at once.
    controls.toggle(b.node.key);
    expect(step(controls, 2000).moving).toBe(false);
    for (const p of parts) expect([p.position.length(), p.quaternion.w, p.scale.y]).toEqual([0, 1, 1]);
  });

  it("opens a door in a slanted wall square to it, by hand", () => {
    const b = built(slanted("lift high 1200 head 3500"));
    const { groups, controls } = preview(b.mesh, b.scene, b.r.storeys);
    controls.toggle(b.node.key);
    step(controls, 420);
    // Back on the hall's own axes, where the figures are the straight hall's.
    const back = (parts: Object3D[]) =>
      box(parts.flatMap(vertices).map(([x, y, z]): Point => [0.8 * x + 0.6 * y, 0.8 * y - 0.6 * x, z]));
    const parts = groups.get(b.node.key)!.g.children;
    near(back(parts.slice(0, 2)), [
      [1025, 4525],
      [240, 280],
      [3500, 4700],
    ]);
    near(back(parts.slice(2)), [
      [1025, 4525],
      [240, 2540],
      [4660, 4700],
    ]);
  });

  it("draws each leaf's own solid in each object", () => {
    for (const src of [hall("lift high 1200 head 3500"), hall("slide both").replace("garage", "barn")]) {
      const b = built(src);
      const parts = preview(b.mesh, b.scene, b.r.storeys).groups.get(b.node.key)!.g.children;
      expect(parts.map((p) => p.userData.leaf)).toEqual(b.node.shells.map((_, i) => i));
      for (const [i, { positions: p, indices }] of b.node.shells.entries()) {
        const solid = Array.from(
          { length: p.length / 3 },
          (_, k): Point => [p[3 * k]! / 1000, p[3 * k + 2]! / 1000, p[3 * k + 1]! / 1000],
        );
        sameCorners(vertices(parts[i]!), solid, `leaf ${i}`);
        expect((parts[i] as Mesh).geometry.index!.count).toBe(indices.length);
      }
    }
  });

  it("splits a panel into its sections and a pair into its two leaves, and nothing else", () => {
    const { mesh, node } = built(hall("lift high 1200 head 3500"));
    expect(leafRuns(node)).toEqual(node.shells.map((s) => s.indices.length));
    for (const n of mesh.nodes) if (n !== node) expect(leafRuns(n)).toBeUndefined();
    expect(leafRuns(built(hall("head 3500")).node)).toBeUndefined();
    const pair = built(hall("slide both").replace("garage", "barn"));
    expect(leafRuns(pair.node)).toEqual(pair.node.shells.map((s) => s.indices.length));
    expect(pair.node.shells).toHaveLength(2);
  });
});

describe("a door without the clause", () => {
  it("moves as it did: a garage door by its own height, straight up", () => {
    const b = built(hall("head 3500"));
    const { groups, controls } = preview(b.mesh, b.scene, b.r.storeys);
    const [part, ...others] = groups.get(b.node.key)!.g.children;
    expect(others).toEqual([]);
    controls.toggle(b.node.key);
    for (const up of [1750, 3500]) {
      step(controls, 210);
      expect(part!.position.toArray()).toEqual([0, up, 0]);
      expect(part!.quaternion.toArray().map(Math.abs)).toEqual([0, 0, 0, 1]);
    }
  });

  /** Taken from `main`'s `leaves.ts` (781ed84f) with this body: every door and window of the plans below, at five times. */
  // RM9.630: parallel jambs on curved doorways (was 3635078e).
  // RM9.347: both bedroom windows moved (was 3635078e).
  // RM9.1103: hexagon-pavilion and showcase/garden-cottage write `slide right` (was c99c9fed).
  const POSES = { doors: 244, pairs: 11, sha: "b429faa060fd86ab2506524dda78f23415dabb225ab68397d3633e7e63f05a1f" }; // RM9.949 (was 3b0121f3)
  it("takes the poses it took, one solid or a pair, in every shipped plan and every kind", { timeout: 60_000 }, () => {
    const kinds = ["hinged", "double", "sliding", "barn", "pocket", "bifold", "glazed_sliding", "garage"].flatMap((k) =>
      ["", ...(k === "barn" || k === "pocket" ? ["slide both", "slide right"] : [])].map((c) =>
        hall(c).replace("door garage", `door ${k}`),
      ),
    );
    const rows: string[] = [];
    let doors = 0;
    let pairs = 0;
    let refused = 0;
    for (const src of [...EXAMPLES_LIST.map(([, s]) => s), ...Object.values(STRESS_PLANS), ...kinds]) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) {
        refused++;
        continue;
      }
      const mesh = buildMesh(r.scene);
      const { groups, controls } = preview(mesh, r.scene, r.storeys);
      const seen = new Set<string>();
      for (const n of mesh.nodes) {
        const id = `${n.level}/${n.kind}/${n.id}`;
        if ((n.kind !== "door" && n.kind !== "window") || seen.has(id)) continue;
        seen.add(id);
        controls.toggle(n.key);
      }
      for (let k = 0; k < 5; k++) {
        step(controls, 84);
        for (const n of mesh.nodes) {
          if (n.kind !== "door" && n.kind !== "window") continue;
          const parts = groups.get(n.key)!.g.children;
          if (k === 0 && n.kind === "door" && !n.part) {
            doors++;
            if (parts.length === 2) pairs++;
          }
          // `+ 0` after rounding: no -0.
          for (const p of parts)
            rows.push(
              `${n.key} ${[...p.position.toArray(), ...p.quaternion.toArray()].map((v) => Math.round(v * 1e5) / 1e5 + 0)}`,
            );
        }
      }
    }
    expect(refused).toBe(0);
    expect(pairs).toBeGreaterThan(3);
    expect({ doors, pairs, sha: sha256(rows.join("\n")) }).toEqual(POSES);
  });

  /** Taken from `main`'s source (781ed84f) before the sections were there: the scene, the mesh and the GLB. */
  const PINS = {
    scene: "43dcb188e12063376194a38ef0d99b6069b2ae21242bf1202536cfba2078da05",
    mesh: "7d3279aae90f9c509f6d3dab8f2969c8b12a209735d078d6d6efb1cc3867b835",
    glb: "9ce58744822e74f04eff897dc4bee5694d32005be4fb079e81793794b6a1b65d",
  };
  it("is the scene, the mesh and the file it was", async () => {
    const { scene, mesh } = built(hall("head 3500"));
    const { meta: _meta, ...drawn } = scene;
    const glb = await writeGlb(mesh, { generator: PIN_GENERATOR });
    expect({ scene: sha256(JSON.stringify(drawn)), mesh: sha256(JSON.stringify(mesh)), glb: sha256(glb) }).toEqual(
      PINS,
    );
  });

  it("has no `lift` and no sections in any shipped plan", { timeout: 60_000 }, () => {
    const plans = [...EXAMPLES_LIST.map(([, s]) => s), ...Object.values(STRESS_PLANS)];
    let doors = 0;
    for (const src of plans) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      for (const o of r.scene.levels.flatMap((l) => l.openings)) {
        if (o.kind === "door") doors++;
        expect(o).not.toHaveProperty("lift");
        expect(liftSections(o)).toBeNull();
      }
    }
    expect(doors).toBeGreaterThan(100);
    expect(Object.values(EXAMPLE_FILES).some((s) => /\blift (standard|high|vertical)\b/.test(s))).toBe(false);
  });

  it("is what a core with no `lift` gives, the one panel", () => {
    // Core 1.79.0 resolves no `lift` on a door: the same storeys without it.
    const { r, mesh } = built(hall("lift high 1200 head 3500"));
    const older = r.storeys.map((s) => ({
      ...s,
      ir: { ...s.ir, elements: s.ir.elements.map((e) => ({ ...e, lift: undefined }) as typeof e) },
    }));
    const scene = buildScene3D(older, { coreVersion: "1.79.0" });
    expect(scene.levels[0]!.openings[0]).not.toHaveProperty("lift");
    const old = buildMesh(scene);
    expect(old.nodes.find((n) => n.key === "L1/door:gate")!.shells).toHaveLength(1);
    expect(old.assumptions.some((a) => a.rule === "door-lift-sections")).toBe(false);
    expect(mesh.nodes.map((n) => n.key)).toEqual(old.nodes.map((n) => n.key));
  });
});

describe("Scene3D", () => {
  it("writes the core's figures, and refuses a `lift` that does not fit its door", () => {
    const { scene, o } = built(hall("lift high 1200 head 3500"));
    expect(o.lift).toEqual({ rises: 1_200_000, depth: 2_300_000 });
    expect(built(hall("lift vertical")).o.lift).toEqual({ rises: 2_100_000, depth: 0 });
    const issues = (change: (o: Record<string, unknown>) => void): string[] => {
      const copy = structuredClone(scene) as Scene3D;
      change(copy.levels[0]!.openings[0] as unknown as Record<string, unknown>);
      return validateScene3D(copy).map((i) => i.path);
    };
    expect(issues(() => {})).toEqual([]);
    expect(issues((d) => (d.lift = { rises: 1_200_000, depth: 2_300_001 }))).toEqual(["/levels/0/openings/0/lift"]);
    expect(issues((d) => (d.doorKind = "barn"))).toEqual(["/levels/0/openings/0/lift"]);
    expect(issues((d) => (d.lift = { rises: -1, depth: 3_500_001 }))).toEqual(["/levels/0/openings/0/lift/rises"]);
    expect(issues((d) => (d.lift = { rises: 3_500_000 }))).toContain("/levels/0/openings/0/lift/depth");
  });
});
