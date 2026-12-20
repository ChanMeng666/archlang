import { describe, it, expect } from "vitest";
import { glide, readBookmarks, readShot, MAX_VIEWS, type Shot } from "../src/viewpoints.js";

const stair: Shot = {
  level: null,
  eye: 1750,
  light: { mode: "Presentation", bearing: 265, hour: 10.5 },
  view: {
    camera: "walk",
    storeys: "all",
    roof: true,
    pose: { position: [1000, 3200, 3100], yaw: 1, pitch: -0.56, level: 2, fov: 63, stair: { id: "s", from: 1, to: 2 } },
  },
};
describe("visitor cameras", () => {
  it("preserves the stair locator, lens, eye height and daylight and drops unrelated fields", () => {
    expect(readShot({ ...stair, extra: "ignored" })).toEqual(stair);
    const data = JSON.stringify(Array(MAX_VIEWS + 3).fill({ ...stair, name: "楼梯" }));
    const list = readBookmarks(data);
    expect(list).toHaveLength(MAX_VIEWS);
    expect(list[0]).toEqual({ ...stair, name: "楼梯" });
  });
  it("rejects malformed bookmarks and links before a camera receives them", () => {
    expect(readShot({ ...stair, view: { ...stair.view, roof: "false" } })).toBeUndefined();
    expect(readBookmarks("[null,{}]")).toEqual([]);
    expect(readBookmarks("{")).toEqual([]);
    expect(readShot({ ...stair, eye: Infinity })).toBeUndefined();
    expect(readShot({ ...stair, light: { ...stair.light, mode: "unknown" } })).toBeUndefined();
    const view = { camera: "free", storeys: 1, position: [4, 5, 6], target: [1, 2, 3], fov: 45 };
    expect(readShot({ ...stair, view })).toBeDefined();
    for (const patch of [
      { target: [4, 5, 6] },
      { position: [1, 2] },
      { fov: 0 },
      { storeys: -1 },
      { target: [1, NaN, 3] },
    ]) {
      expect(readShot({ ...stair, view: { ...view, ...patch } })).toBeUndefined();
    }
  });
  it("crosses the angle wrap without a long turn and maintains the orbit radius", () => {
    const half = glide(
      { camera: "free", storeys: "all", position: [10, 0, -100], target: [0, 0, 0], fov: 40 },
      { camera: "free", storeys: "all", position: [-10, 0, -100], target: [0, 0, 0], fov: 60 },
      0.5,
    );
    expect(half.position[0]).toBeCloseTo(0);
    expect(half.position[2]).toBeCloseTo(-Math.hypot(10, 100));
    expect(half.fov).toBe(50);
  });
});
