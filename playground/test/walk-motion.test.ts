import { adaptPlan, buildMesh, walkBuilding, type WalkPose, walkRoute } from "@chanmeng666/archlang-3d";
import riverside from "../../examples/showcase/riverside-house.arch?raw";
import { mapFloor } from "../src/walk-plan.js";
import { followRoute } from "../src/walk-follow.js";
import { describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import * as navigation from "@chanmeng666/archlang-3d";
import type { ViewControl } from "@chanmeng666/archlang-3d/browser";
import turning from "../../examples/turning-stair.arch?raw";
import library from "../../examples/showcase/library-pavilion.arch?raw";
import { type Controls, resolutionGovernor, rotate, stickVector, walkMotion } from "../src/walk-motion.js";

const forward: Controls = { forward: 1, right: 0, yaw: 0, pitch: 0, fast: false, precise: false };
const rest = { ...forward, forward: 0 };

function floors(source: string) {
  const plan = adaptPlan(source);
  if (!plan.ok) throw new Error(plan.refusal.message);
  return walkBuilding(plan.scene.levels);
}

describe("walk map", () => {
  function building(outdoor: string, site = "") {
    const plan = adaptPlan(`plan "Terrace" {
  units mm
  height 2600
  ${site}
  wall id=w exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  room id=in at (0,0) size 6000x4000
  door id=d at (3000,4100) width 900 wall w
  outdoor id=t ${outdoor} at (0,4200) size 6000x3000
}`);
    if (!plan.ok) throw new Error(plan.refusal.message);
    return walkBuilding(plan.scene.levels, 1600, buildMesh(plan.scene))[0]!;
  }

  it("keeps the visitor on the map through the door to the terrace without extending the route grid", () => {
    const floor = building("deck");
    const map = mapFloor(floor);
    let pose = floor.place(3000, 2000, Math.PI, 0)!;
    for (let i = 0; i < 80; i++) pose = floor.move(pose, 50, 0);
    expect(pose.position[2]).toBeCloseTo(6000);
    expect(floor.extent).toEqual({ x: -200, z: -200, width: 6400, depth: 4400 });
    expect(map.extent).toEqual({ x: -200, z: -200, width: 6400, depth: 7400 });
    expect(map.outdoor).toContain("6000,7200");
    expect(floor.roomAt(pose.position)).toBeNull();
  });

  it("fits omitted tops without drawing them or growing the route grid", () => {
    const floor = building("deck");
    const map = mapFloor({
      ...floor,
      outdoorFaces: () => [],
      outdoorOmission: () => ({ left: -3000000, near: -500000, right: 7000000, far: 7200000 }),
    });
    expect(map).toEqual({ incomplete: true, outdoor: "", extent: { x: -3000, z: -500, width: 10000, depth: 7700 } });
    expect(floor.extent.depth).toBe(4400);
  });

  it("marks the collapsed map, releases it on exit and builds fresh floors on re-entry", async () => {
    const floor = building("deck");
    const dom = new JSDOM();
    const build = vi.spyOn(navigation, "walkBuilding");
    try {
      vi.stubGlobal("window", dom.window);
      vi.stubGlobal("document", dom.window.document);
      vi.stubGlobal("Option", dom.window.Option);
      vi.stubGlobal("cancelAnimationFrame", vi.fn());
      vi.stubGlobal("matchMedia", () => ({ matches: false }));
      const { mountWalk } = await import("../src/walk3d.js");
      const stage = document.createElement("div");
      const canvas = document.createElement("canvas");
      const top = document.createElement("div");
      stage.append(canvas, top);
      const walk = mountWalk(
        stage,
        canvas,
        top,
        document.createElement("div"),
        () => true,
        vi.fn(),
        () => false,
        vi.fn(),
        vi.fn(),
        () => undefined,
      );
      let changed: () => void = vi.fn();
      const view = {
        onChange: (fn: () => void) => {
          changed = fn;
          return vi.fn();
        },
        state: () => ({}),
        walk: vi.fn(),
        restore: () => changed(),
        at: vi.fn(),
        camera: "free",
      } as unknown as ViewControl;
      build
        .mockReturnValueOnce([
          {
            ...floor,
            outdoorFaces: () => [],
            outdoorOmission: () => ({ left: 0, near: 4200000, right: 6000000, far: 7200000 }),
          },
        ])
        .mockReturnValueOnce([floor]);
      walk.bind(view, [floor.level]);
      const toggle = top.querySelector<HTMLButtonElement>(".walk-toggle")!;
      const open = stage.querySelector<HTMLButtonElement>(".atlas-open")!;
      toggle.click();
      expect(open.textContent).toBe("Partial map · 1/1");
      open.click();
      expect(stage.querySelector(".atlas-heading strong")?.textContent).toBe("Outdoor map incomplete");
      expect(stage.querySelector(".atlas-list button")).not.toBeNull();
      walk.stop(); // Suspending controls leaves the walk live.
      expect(open.textContent).toBe("Partial map · 1/1");
      expect(stage.querySelector(".walk-map path")).not.toBeNull();
      toggle.click();
      expect(walk.active).toBe(false);
      expect(
        stage.querySelector(".walk-map path, .atlas-levels button, .atlas-list button, .walk-rooms option"),
      ).toBeNull();
      toggle.click();
      expect(build).toHaveBeenCalledTimes(2);
      expect(open.textContent).toBe("Map · 1/1");
      expect(stage.querySelector('.walk-map path[fill-rule="nonzero"]')).not.toBeNull();
      walk.bind();
      expect(stage.querySelector(".walk-map path, .atlas-levels button")).toBeNull();
    } finally {
      build.mockRestore();
      vi.unstubAllGlobals();
      dom.window.close();
    }
  });

  it("leaves water and a lower patio outside the map", () => {
    for (const floor of [building("water"), building("patio", "site { ground -400 }")]) {
      expect(floor.place(3000, 6000, 0, 0)).toBeUndefined();
      expect(mapFloor(floor)).toEqual({ outdoor: "", extent: floor.extent });
    }
  });
});

describe("walking controls", () => {
  it("gets from the living room to the upstairs bedroom around furniture at different frame rates", () => {
    const building = floors(riverside);
    const start = building[0].start!.pose;
    const end = building[1].stops.find((s) => s.room === "r_bed2")!.pose;
    const job = walkRoute(building, start, end);
    let result = job.next();
    while (!result.done) result = job.next();
    for (const reduced of [true, false]) {
      const route = followRoute(result.value!, true);
      let pose = start;
      let done = false;
      const rooms = new Set<string | null>();
      for (let frame = 0; frame < 1500 && !done; frame++) {
        const floor = building.find((f) => f.level.level === pose.level)!;
        if (!pose.stair) rooms.add(floor.roomAt(pose.position));
        const step = route.step(floor, pose, reduced ? 1 / 30 : 1 / 20, reduced)!;
        expect(Math.abs(step.pose.position[1] - pose.position[1])).toBeLessThan(110);
        if (reduced) expect(step.pose.yaw).toBe(start.yaw);
        pose = step.pose;
        done = step.done;
      }
      expect(done).toBe(true);
      expect(rooms.has("r_hall")).toBe(true);
      expect(rooms.has("r_landing")).toBe(true);
      expect(route.remaining).toBe(0);
      expect(pose.position).toEqual(end.position);
    }
  });

  it("holds the route at a closed door and eases into the saved pitch before arriving", () => {
    const floor = floors(turning)[0];
    const start = floor.entrances[0].pose;
    const goal = { ...floor.move(start, 900, 0), pitch: 1.1 };
    const route = followRoute([start, goal], true);
    const length = route.remaining;
    for (let n = 0; n < 20; n++) {
      expect(route.step(floor, start, 0.04, false, () => true)?.blocked).toBe(true);
      expect(route.remaining).toBe(length);
    }
    const tilt = followRoute([start, { ...start, pitch: goal.pitch }], true);
    let pose = start;
    for (let i = 0; i < 120; i++) {
      const step = tilt.step(floor, pose, 0.025, false)!;
      expect(Math.abs(step.pose.pitch - pose.pitch)).toBeLessThan(0.04);
      pose = step.pose;
      if (step.done) break;
    }
    expect(pose.pitch).toBe(goal.pitch);
  });

  it("eases into a stride, brakes to rest, and respects precision over sprint", () => {
    const floor = floors(turning)[0];
    const pose = floor.entrances[0].pose;
    const motor = walkMotion();
    const distance = (p: WalkPose) => Math.hypot(p.position[0] - pose.position[0], p.position[2] - pose.position[2]);
    const step = (input: Controls, reduced = true) => distance(motor.step(floor, pose, input, 1 / 60, false, reduced));
    const first = step(forward, false);
    const second = step(forward, false);
    expect(second).toBeGreaterThan(first);
    expect(step(rest, false)).toBeLessThan(second);
    for (let i = 0; i < 30; i++) step(rest, false);
    expect(motor.moving).toBe(false);
    const normal = step(forward);
    expect(normal).toBeGreaterThan(second);
    expect(step({ ...forward, fast: true })).toBeGreaterThan(normal);
    expect(step({ ...forward, fast: true, precise: true })).toBeLessThan(normal);
    expect(step(rest)).toBe(0);
    expect(rotate(pose, 0, 10).pitch).toBeLessThan(Math.PI / 2);
    const limit = rotate(pose, 0, 10);
    expect(rotate(limit, 0, 0.1)).toBe(limit);
    expect(rotate(limit, 0.1, 0.1).yaw).toBeCloseTo(limit.yaw + 0.1);
  });

  it("keeps loose thumb placement on course without filtering deliberate strafing or looking", () => {
    expect(stickVector(2, 1, 36, false)).toEqual({ x: 0, y: 0 });
    expect(stickVector(36, 0, 36, false)).toEqual({ x: 1, y: 0 });
    expect(stickVector(8, -40, 36, true).x).toBeGreaterThan(0.12);
    const diagonal = stickVector(30, -30, 36, false);
    expect(diagonal.x).toBeCloseTo(Math.SQRT1_2);
    expect(diagonal.y).toBeCloseTo(-Math.SQRT1_2);
    const building = floors(turning);
    for (const floor of building) {
      const { pose, target } = floor.entrances[0];
      for (const offset of [-8, 8]) {
        const stick = stickVector(offset, -40, 36, false);
        const input = { ...forward, forward: -stick.y, right: stick.x };
        const motor = walkMotion();
        let p = pose;
        for (let i = 0; i < 100 && (p.stair || p.level !== target); i++) {
          const here = building.find((f) => f.level.level === p.level)!;
          p = motor.step(here, p, input, 0.1, true, false);
        }
        expect(p.stair).toBeUndefined();
        expect(p.level).toBe(target);
      }
    }
  });

  it("guides a forward walk up and down quarter-turn and return stairs even at low frame rates", () => {
    for (const source of [turning, library]) {
      const building = floors(source);
      for (const floor of building) {
        expect(floor.entrances.length).toBeGreaterThan(0);
        for (const { pose, target } of floor.entrances) {
          for (const fps of [10, 60]) {
            const motor = walkMotion();
            let p = pose;
            for (let i = 0; i < fps * 15 && (p.stair || p.level !== target); i++) {
              const here = building.find((f) => f.level.level === p.level)!;
              p = motor.step(here, p, forward, 1 / fps, true, false);
            }
            expect(p.stair).toBeUndefined();
            expect(p.level).toBe(target);
            expect(p.pitch).toBe(pose.pitch);
          }
        }
      }
    }
  });

  it("lets manual look and strafe take over until the next forward press", () => {
    const floor = floors(turning)[0];
    const base = floor.entrances[0].pose;
    const onStair = rotate(floor.move(base, 1200, 0), 0.3, 0);
    expect(onStair.stair).toBeDefined();
    const motor = walkMotion();
    const step = (input: Controls) => motor.step(floor, onStair, input, 1 / 60, true, false);
    motor.look();
    expect(step(forward).yaw).toBe(onStair.yaw);
    step(rest);
    expect(step(forward).yaw).not.toBe(onStair.yaw);
    expect(step({ ...forward, right: 1 }).yaw).toBe(onStair.yaw);
    expect(step(forward).yaw).toBe(onStair.yaw);
  });
});

it("adapts after sustained slow frames, recovers gradually, and restores full resolution on idle", () => {
  const governor = resolutionGovernor();
  let now = 10;
  const sample = (ms: number) => {
    now += ms;
    return governor.sample(now);
  };
  expect(sample(0)).toBe(1);
  for (let i = 0; i < 5; i++) {
    expect(sample(42)).toBe(1);
    expect(sample(0)).toBe(1);
  }
  expect(sample(42)).toBe(0.6);
  for (let i = 0; i < 6; i++) sample(16);
  expect(sample(0)).toBeCloseTo(0.7);
  expect(governor.reset()).toBe(true);
  expect(sample(16)).toBe(1);
  expect(governor.reset()).toBe(false);
  for (let i = 1; i <= 12; i++) {
    expect(governor.sample(i * 310, true)).toBe(i < 4 ? 1 : 0.5);
  }
  expect(governor.reset()).toBe(true);
  expect(governor.sample(5000)).toBe(1);
});
