/**
 * One stair, read by everything that reads it (card RM9.584, on RM9.576's fix): two flights of 14 risers, 2800 mm
 * each, 5600 mm in all, and a landing between them at 2800. The door on it, `describe`, `lint`, the Scene3D, the
 * mesh, a section and the walk are asked for the same figures, worked out here from the storey heights alone.
 */
import { describe as facts, lint } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, drawView, walkBuilding } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import type { WalkPose } from "../src/replay/walk.js";
import { sectionView } from "../src/section/view.js";
import { WORLD } from "./corpus.js";
import { inside } from "./probe.js";

const MM = 1000;
/** The floor finish the stair stands on, 5 mm. */
const FINISH = 5;
const STAIR = (dir: string): string => `stair id=st dir ${dir} width 1000 {
      flight at (8300,2000) size 1000x3600 risers 14
      landing at (8300,900) size 2260x1100
      flight at (9560,2000) size 1000x3600 risers 14
    }`;
const SHELL = `wall id=n exterior thickness 300 { (6850,750) (12150,750) (12150,8150) (6850,8150) close }
    room id=r at (7000,900) size 5000x7100`;
const VOID = "void id=v at (8300,900) size 2260x4700";
const ON_LANDING = "door id=front at (9430,750) width 900 wall n on st.landing swing inward";

interface Written {
  /** The number of the lowest storey. */
  first?: number;
  /** Whether a storey is written at 2800, which the stair passes; else the lower one is 5600 high. */
  between?: boolean;
  /** Which of the storeys over the lowest write a `void` over the stair. */
  voids?: "all" | "not between" | "not on top";
  door?: string;
  placed?: string;
  look?: string;
}
function plan({ first = 0, between = true, voids = "all", door = ON_LANDING, placed, look = "west" }: Written): string {
  const bodies = [
    [SHELL, STAIR("up"), door],
    ...(between ? [[SHELL, voids === "not between" ? "" : VOID]] : []),
    [SHELL, STAIR("down"), voids === "not on top" ? "" : VOID],
  ].map((b) => b.join("\n    "));
  const heights = between ? [2800, 2800, 2800] : [5600, 2800];
  const heads = placed ? bodies.map((b, i) => `  component k${i}() {\n    ${b}\n  }\n`).join("") : "";
  const levels = bodies.map(
    (b, i) =>
      `  level ${first + i} height ${heights[i]} slab 200 {\n    ${placed ? `place k${i}() as a at (0,0) ${placed}` : b}\n  }\n`,
  );
  return `plan "P" {\n  units mm\n${first < 0 ? "  datum level 0\n" : ""}  section A (8700,-1000)->(8700,9000) look ${look}\n${heads}${levels.join("")}}\n`;
}

/** Walk up (or down) the stair from its entrance on `from`, steered by the walk's own guide, 60 mm a step. */
function climb(source: string, from: number): { end: WalkPose; eyes: number[] } | undefined {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(JSON.stringify(r.refusal));
  const floor = walkBuilding(r.scene.levels, 1600, buildMesh(r.scene)).find((f) => f.level.level === from);
  const start = floor?.entrances[0];
  if (!floor || !start) return undefined;
  let pose = start.pose;
  const eyes: number[] = [];
  // 9.5 m of stair and landing at 60 mm: 166 steps.
  for (let k = 0; k < 220; k++) {
    const way = floor.guide(pose, start.target > from);
    const next = floor.move(way ? { ...pose, yaw: way.yaw } : pose, 60, 0);
    if (next.position.every((v, i) => v === pose.position[i])) break;
    pose = next;
    eyes.push(pose.position[1]);
    if (!pose.stair && pose.level === start.target) break;
  }
  return { end: pose, eyes };
}
const said = (source: string): string[] =>
  lint(source, { world: WORLD })
    .map((d) => d.code as string)
    // The rooms of these storeys have no other door; no finding of a stair is left out.
    .filter((c) => c !== "W_ROOM_DISCONNECTED" && c !== "W_NO_ENTRANCE");

describe("two flights of 2800 mm, 5600 in all, the landing at 2800", () => {
  it.each<[string, Written, number]>([
    ["past a storey", {}, 2],
    ["with no storey between", { between: false }, 1],
    ["from a basement to the storey over the ground", { first: -1 }, 2],
    ["from two storeys down to the ground", { first: -2 }, 2],
    ["mirrored across x", { placed: "mirror x" }, 2],
    ["mirrored across y", { placed: "mirror y" }, 2],
    ["turned", { placed: "rotate 90" }, 2],
  ])("%s", (_name, written, stops) => {
    const src = plan(written);
    const first = written.first ?? 0;
    // The core: the riser of the whole climb, the doorway at the landing, no finding on either.
    const d = facts(src, { world: WORLD, facts: ["stairs"] });
    const low = d.levels?.[0];
    expect(low?.stairs?.[0]).toMatchObject({ risers: 28, riser_mm: 200, landings: [{ after_riser: 14 }] });
    // A landing over its own storey is given no level, and the reason is; the door on it has its own.
    expect(low?.stairs?.[0]?.landings[0]).toMatchObject(
      stops === 2 ? { level_omitted: "skips-storey" } : { level_mm: 2800 },
    );
    const datum = first * 2800;
    expect(low?.doors?.[0]).toMatchObject({ sill: 2800, level: datum + 2800 });
    expect(said(src)).toEqual([]);
    // The Scene3D and the mesh.
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(JSON.stringify(r.refusal));
    const door = r.scene.levels[0]?.openings.find((o) => o.id.endsWith("front"));
    expect(door?.sill).toBe(2800 * MM);
    const base = r.scene.levels[0]?.elevation as number;
    expect((r.scene.levels[stops]?.elevation as number) - base).toBe(5600 * MM);
    const built = collectMesh(r.scene);
    const stairs = built.mesh.nodes.filter((n) => n.kind === "stair" && !n.part);
    expect(stairs).toHaveLength(1);
    const heights = stairs[0]?.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1)) ?? [];
    // Its last tread is one riser under the floor it arrives at.
    expect(Math.max(...heights)).toBe(base + (5600 - 200 + FINISH) * MM);
    // A section through the first flight cuts the stair up to the landing, drawn at the level its door has.
    const cut = built.solids.filter((s) => s.kind === "stair");
    expect(cut.length).toBeGreaterThan(0);
    if (!written.placed) {
      const { bands } = sectionView(built, { kind: "section", look: "left", at: 8700 * MM });
      const tops = bands.filter((b) => b.cells.some((c) => c.cut && /stair:st/.test(c.key))).map((b) => b.z1);
      expect(Math.max(...tops)).toBe(base + 2800 * MM);
    }
    // The walk: up and down the whole of it, never back, with the eye 1600 over each floor.
    const up = climb(src, first);
    const elevation = base / MM;
    expect(up?.end.stair).toBeUndefined();
    expect(up?.end.level).toBe(first + stops);
    expect(up?.end.position[1]).toBeCloseTo(elevation + 5600 + 1600, 6);
    expect(up?.eyes.every((y, k, all) => k === 0 || y >= (all[k - 1] as number) - 1e-6)).toBe(true);
    // It is level at the landing: several steps at 2800, and at no other height between the two floors.
    const level =
      up?.eyes.filter((y, k, all) => y === all[k - 1] && y > elevation + 1700 && y < elevation + 7100) ?? [];
    expect(level.length).toBeGreaterThan(5);
    for (const y of level) expect(y).toBeCloseTo(elevation + 2800 + 1600, 6);
    const down = climb(src, first + stops);
    expect(down?.end.level).toBe(first);
    expect(down?.end.position[1]).toBeCloseTo(elevation + 1600, 6);
  });

  it("the clear height along the way is the mesh's alone: `describe` gives one at a roof, and here is none", () => {
    /** Over each tread's middle, up to the slab or the stair's own underside: what the first solid leaves clear. */
    const clear = (src: string): number[] => {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) throw new Error(JSON.stringify(r.refusal));
      const over = buildMesh(r.scene).nodes.filter((n) => n.kind === "slab" || (n.kind === "stair" && !n.part));
      return Array.from({ length: 13 }, (_, k) => {
        const [x, y, top] = [8800, 5600 - ((k + 0.5) * 3600) / 13, 200 * (k + 1) + FINISH];
        for (let z = top + 10; z < 9000; z += 10)
          if (over.some((n) => n.shells.some((s) => inside(s, [x * MM, z * MM, y * MM])))) return z - top;
        return Infinity;
      });
    };
    // Under its two voids nothing is over the first flight.
    expect(clear(plan({}))).toEqual(Array(13).fill(Infinity));
    // The void between begins at y 4500: the slab, its underside at 2600, stands over the treads whose middle is
    // south of it, the first 4 (the 4th at y 4630.77, the 5th at 4353.85): 2600 − 205, and 200 less each.
    const low = plan({}).replace(VOID, VOID.replace("2260x4700", "2260x3600"));
    expect(clear(low).map((h) => (h === Infinity ? h : Math.round(h / 20) * 20))).toEqual([
      ...[2395, 2195, 1995, 1795].map((h) => Math.round(h / 20) * 20),
      ...Array(9).fill(Infinity),
    ]);
    // 1795 is under the 2000 the core asks for at a roof. No reader of the core says so of a slab.
    const stairs = facts(low, { world: WORLD, facts: ["stairs"] }).levels?.flatMap((l) => l.stairs ?? []) ?? [];
    expect(stairs.length).toBeGreaterThan(0);
    for (const s of stairs) expect(s).not.toHaveProperty("under_roof");
    expect(said(low)).toEqual([]);
  });

  it("a view of it, from whichever side, changes no reading of the building", () => {
    const readings = (src: string) => {
      const { levels } = facts(src, { world: WORLD, facts: ["stairs"] });
      return JSON.stringify([levels?.map((l) => [l.stairs, l.doors]), lint(src, { world: WORLD })]);
    };
    const src = plan({});
    const before = readings(src);
    for (const ask of [{ kind: "section" }, { kind: "elevation", side: "top" }] as const)
      expect(drawView(src, ask, { world: WORLD }).ok).toBe(true);
    expect(readings(src)).toBe(before);
    // The same length of source either way, so that no span moves either.
    expect(readings(plan({ look: "east" }))).toBe(before);
  });
});

describe("what is wrong with the plan is met where it is", () => {
  it("no void on the storey it passes: the visitor stops under that slab, from below and from above", () => {
    const src = plan({ voids: "not between" });
    const up = climb(src, 0);
    expect(up?.end.stair).toMatchObject({ from: 0, to: 2 });
    // The slab over the first storey is 200 thick: its underside is at 2600.
    expect(Math.max(...(up?.eyes ?? []))).toBeLessThan(2600);
    expect(Math.max(...(up?.eyes ?? []))).toBeGreaterThan(2600 - 60);
    // From above the eye comes down to 1600 over that slab, within one step of it.
    const eyes = climb(src, 2)?.eyes ?? [];
    expect(eyes.length).toBeGreaterThan(20);
    expect(Math.min(...eyes)).toBeGreaterThan(2800 + 1600);
    expect(Math.min(...eyes)).toBeLessThan(2800 + 1600 + 60);
  });

  it("no void on the storey it arrives at: the walk stops there, and lint names it", () => {
    const src = plan({ voids: "not on top" });
    expect(said(src)).toEqual(["W_STAIR_NO_VOID"]);
    const up = climb(src, 0);
    expect(up?.end.stair).toMatchObject({ from: 0, to: 2 });
    expect(Math.max(...(up?.eyes ?? []))).toBeLessThan(5400);
    expect(Math.max(...(up?.eyes ?? []))).toBeGreaterThan(5400 - 60);
  });

  it("a door beside the landing that is not written on it stays at the floor, its leaf 2100 high under the landing", () => {
    const src = plan({ door: ON_LANDING.replace(" on st.landing", "") });
    expect(said(src)).toEqual([]);
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(JSON.stringify(r.refusal));
    const door = r.scene.levels[0]?.openings.find((o) => o.id === "front");
    expect([door?.sill, door?.head, door?.on]).toEqual([0, 2100 * MM, undefined]);
    expect(climb(src, 0)?.end.level).toBe(2);
  });
});
