/**
 * The viewer's own cameras and its clicks (card RM9.419), mounted without a browser: `mountReplay`
 * runs on a stand-in canvas and a renderer that draws nothing and keeps the camera it is given. The free
 * camera and a camera the viewer places take their near plane from `nearPlane`, and a click hits only what
 * the free camera draws. No pixel is drawn here, so nothing is proved about a picture.
 */
import { compile } from "@chanmeng666/archlang";
import type { PerspectiveCamera, Scene } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, type Vec3, viewMesh } from "../src/index.js";
import { replayPayload } from "../src/node.js";
import { mountReplay, nearPlane, type ReplayHandle, type ViewControl } from "../src/replay/mount.js";
import { WORLD } from "./corpus.js";

/** The cameras drawn from, latest last. */
const drawn = vi.hoisted(() => [] as Array<{ near: number; far: number; position: number[] }>);

vi.mock("three", async (original) => {
  class Renderer {
    shadowMap = {};
    setPixelRatio() {}
    setSize() {}
    render(scene: Scene, camera: PerspectiveCamera) {
      // As three.js's own does, and the clicks' rays read both.
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      drawn.push({ near: camera.near, far: camera.far, position: camera.position.toArray() });
    }
  }
  return { ...(await original<typeof import("three")>()), WebGLRenderer: Renderer };
});

function canvas() {
  const listeners = { addEventListener() {}, removeEventListener() {} };
  return {
    ...listeners,
    style: {},
    ownerDocument: listeners,
    getAttribute: () => null,
    getContext: () => ({ drawImage() {} }),
  } as unknown as HTMLCanvasElement;
}

/** Two rooms and the wall between them, its west face at x = 4950, with a door at y = 2000. */
const TWO_ROOMS = `plan "Two rooms" {
  units mm
  level 1 "Ground floor" height 2600 {
    wall id=shell exterior thickness 300 { (0,0) (18000,0) (18000,12000) (0,12000) close }
    wall id=middle partition thickness 100 { (5000,0) (5000,12000) }
    room id=west at (0,0) size 5000x12000 label "West" uses living
    room id=east at (5000,0) size 13000x12000 label "East" uses living
    door id=front on shell at 1500 width 1000
    door id=between on middle at 2000 width 900
  }
}`;

describe("the viewer's cameras and clicks", () => {
  let handle: ReplayHandle;
  let view: ViewControl;

  beforeAll(() => {
    vi.stubGlobal("document", { createElement: canvas });
    vi.stubGlobal("window", {});
    vi.stubGlobal("Image", class {});
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const plan = adaptPlan(TWO_ROOMS, { world: WORLD });
    if (!plan.ok) throw new Error(plan.refusal.message);
    const mesh = buildMesh(plan.scene);
    const svg = compile(TWO_ROOMS, { world: WORLD }).svg;
    handle = mountReplay(canvas(), replayPayload(viewMesh(mesh, "all"), { title: "t", svg }), undefined, {
      interactive: true,
      presentation: { mesh, levels: plan.scene.levels, storeys: plan.storeys, reduced: () => true },
      inspection: { mesh, onFrame() {} },
      // The last moment of the move, then its end.
      transition: (frame) => {
        frame(1 - 1e-9);
        frame(1);
      },
    });
    view = handle.view as ViewControl;
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  /** Look east at the wall between the rooms from `gap` mm before it, at a point 10 m away on the floor. */
  function lookEast(gap: number, y: number): void {
    const x = 4950 - gap;
    const position: Vec3 = [x, 1500, y];
    view.restore({ camera: "free", position, target: [x + Math.sqrt(1e8 - 1500 ** 2), 0, y], fov: 30, storeys: "all" });
    view.at(1);
  }
  /** The near plane of a drawn camera, beside the shared formula's and the one before the card. */
  function planes(cam: (typeof drawn)[number], target: Vec3) {
    const dist = Math.hypot(...target.map((v, i) => v - (cam.position[i] as number)));
    const r = cam.far - dist;
    return { near: cam.near, shared: nearPlane(dist, r), before: Math.max(10, dist - r) };
  }
  function target(): Vec3 {
    const s = view.state();
    if (s.camera !== "free") throw new Error("not the free camera");
    return s.target;
  }

  it("the free camera draws from the shared near plane", () => {
    lookEast(1000, 7000);
    const { near, shared, before } = planes(drawn.at(-1)!, target());
    expect(near).toBeCloseTo(shared, 6);
    expect(near).toBeCloseTo(200, 6);
    expect(before).toBe(10);
  });

  it("a camera the viewer places itself draws from it too", () => {
    lookEast(1000, 7000);
    drawn.length = 0;
    handle.inspection!.focus({ lo: [8000, 1000, 6000], hi: [9000, 1200, 7000] });
    // The frame the move places, then the free camera's at the same spot.
    expect(drawn).toHaveLength(2);
    for (const cam of drawn) {
      const { near, shared, before } = planes(cam, target());
      expect(near).toBeCloseTo(shared, 3);
      expect(near).toBeGreaterThan(2 * before);
    }
  });

  it("a double-click passes a wall the near plane clips, and lands on the floor drawn behind it", () => {
    // In the middle of the picture, and near its edge, where the ray meets the near plane further on.
    for (const x of [0.5, 0.98]) {
      lookEast(190, 7000);
      expect(view.floorAt(x, 0.5)?.[0]).toBeGreaterThan(5050);
      // A wall just past the near plane is drawn, and catches the click.
      lookEast(210, 7000);
      expect(view.floorAt(x, 0.5)).toBeUndefined();
    }
  });

  it("a click toggles no door the near plane clips", () => {
    lookEast(100, 2000);
    expect(handle.presentation!.toggle(0.5, 0.5)).toBeUndefined();
    lookEast(1000, 2000);
    expect(handle.presentation!.toggle(0.5, 0.5)).toBe("between · Open");
  });
});
