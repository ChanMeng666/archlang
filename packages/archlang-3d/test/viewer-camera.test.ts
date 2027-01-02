/**
 * The viewer's own cameras and its clicks (card RM9.419), mounted without a browser: `mountReplay`
 * runs on a stand-in canvas and a renderer that draws nothing and keeps the camera it is given. The free
 * camera and a camera the viewer places take their near plane from `nearPlane`, and a click hits only what
 * the free camera draws. No pixel is drawn here, so nothing is proved about a picture.
 */
import { compile } from "@chanmeng666/archlang";
import { Mesh, type MeshLambertMaterial, type PerspectiveCamera, type Scene } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, type Vec3, viewMesh } from "../src/index.js";
import { replayPayload } from "../src/node.js";
import { mountReplay, nearPlane, type ReplayHandle, type ViewControl, WALK_NEAR } from "../src/replay/mount.js";
import type { WalkPose } from "../src/replay/walk.js";
import { EXAMPLE_FILES, WORLD } from "./corpus.js";
import { LARGE_SITE } from "./large-site.js";

/** The scene last drawn. */
const last = vi.hoisted(() => ({}) as { scene?: Scene });
/** The cameras drawn from, latest last. */
const drawn = vi.hoisted(() => [] as Array<{ near: number; far: number; position: number[] }>);

vi.mock("three", async (original) => {
  class Renderer {
    shadowMap = {};
    setPixelRatio() {}
    setSize() {}
    dispose() {}
    // A live context: the mount draws nothing while its context is lost (card RM9.14).
    getContext() {
      return { isContextLost: () => false };
    }
    forceContextLoss() {}
    render(scene: Scene, camera: PerspectiveCamera) {
      // As three.js's own does, and the clicks' rays read both.
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      last.scene = scene;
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
    removeAttribute() {},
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

function stubPage(): void {
  vi.stubGlobal("document", { createElement: canvas });
  vi.stubGlobal("window", {});
  vi.stubGlobal("Image", class {});
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
}

describe("the viewer's cameras and clicks", () => {
  let handle: ReplayHandle;
  let view: ViewControl;

  beforeAll(() => {
    stubPage();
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

describe("the roof while the viewer inspects", () => {
  const HUT = `plan "Hut" {
    units mm
    level 1 "Ground floor" height 2600 {
      wall id=shell exterior thickness 300 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000 label "Hut" uses living
      door id=front on shell at 1500 width 900
      roof overhang 500 wall shell ridge x pitch 30
    }
  }`;
  const nothing: ReadonlySet<string> = new Set();
  beforeAll(stubPage);
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  /** The hut at the end of its replay, inspected through a mesh with its roof or without. */
  function inspected(withRoof: boolean) {
    const plan = adaptPlan(HUT, { world: WORLD });
    if (!plan.ok) throw new Error(plan.refusal.message);
    const whole = buildMesh(plan.scene);
    const roof = whole.nodes.find((n) => n.kind === "roof")!.key;
    const mesh = withRoof ? whole : { ...whole, nodes: whole.nodes.filter((n) => n.kind !== "roof") };
    const p = replayPayload(whole, { title: "t", svg: compile(HUT, { world: WORLD }).svg });
    const handle = mountReplay(canvas(), p, undefined, {
      interactive: true,
      inspection: { mesh, onFrame() {} },
    });
    handle.seek(1);
    const view = handle.view as ViewControl;
    view.showRoof(true);
    /** The viewer's own roof, and the one the inspection layer draws in its place. */
    const own = () => last.scene!.children.find((o) => o.name === roof)!.visible;
    const copy = () => {
      let shown = false;
      last.scene!.traverseVisible((o) => {
        if (o.name === roof && o instanceof Mesh && o.parent?.name !== roof) shown = true;
      });
      return shown;
    };
    return { handle, view, roof, own, copy, api: handle.inspection! };
  }

  it("an inspection mesh with a roof draws it in place of the viewer's own", () => {
    const { handle, own, copy, api } = inspected(true);
    expect([own(), copy()]).toEqual([true, false]);
    api.apply({ hidden: nothing, selected: nothing });
    expect([own(), copy()]).toEqual([false, true]);
    api.apply();
    expect([own(), copy()]).toEqual([true, false]);
    handle.dispose();
  });

  it("an inspection mesh without one leaves the viewer's own roof, which its button and `hidden` turn off", () => {
    const { handle, view, roof, own, copy, api } = inspected(false);
    api.apply({ hidden: nothing, selected: nothing });
    expect([own(), copy()]).toEqual([true, false]);
    view.showRoof(false);
    expect(own()).toBe(false);
    view.showRoof(true);
    api.apply({ hidden: new Set([roof]), selected: nothing });
    expect(own()).toBe(false);
    handle.dispose();
  });
});

describe("the ground under the viewer's cameras (card RM9.437)", () => {
  beforeAll(stubPage);
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  function mounted(source: string) {
    const plan = adaptPlan(source, { world: WORLD });
    if (!plan.ok) throw new Error(plan.refusal.message);
    const p = replayPayload(buildMesh(plan.scene), { title: "t", svg: compile(source, { world: WORLD }).svg });
    const handle = mountReplay(canvas(), p, undefined, { interactive: true });
    handle.seek(1);
    return { handle, view: handle.view as ViewControl };
  }
  const pose = (position: Vec3): WalkPose => ({ position, yaw: 0, pitch: 0, level: 1 });
  /** The ground plane is the one mesh that stands in no node's group. */
  const ground = () => last.scene?.children.find((o) => o instanceof Mesh) as Mesh;

  it("a walk draws from its own near plane, whatever the size of the site", () => {
    for (const source of [TWO_ROOMS, LARGE_SITE]) {
      const { handle, view } = mounted(source);
      view.walk(pose([2000, 1600, 6000]));
      expect(drawn.at(-1)?.near).toBe(WALK_NEAR);
      handle.dispose();
    }
  });

  it("no camera the user holds cuts off the ground, even far below the building", () => {
    const hut = (site: string) => `plan "Hut" {
      units mm
      level 1 "Ground floor" height 2600 {
        wall id=shell exterior thickness 300 { (0,0) (3000,0) (3000,3000) (0,3000) close }
        room id=r at (0,0) size 3000x3000 label "Hut" uses living
        door id=front on shell at 1500 width 900
      }
      ${site}
    }`;
    for (const [site, y] of [
      ["", 0],
      ["site { ground -10000 }", -10_000],
    ] as const) {
      const { handle, view } = mounted(hut(site));
      ground().geometry.computeBoundingBox();
      const { min, max } = ground().geometry.boundingBox!;
      expect(min.y).toBe(y);
      const far = () => {
        const { far, position } = drawn.at(-1)!;
        const corners = [min.x, max.x].flatMap((x) => [min.z, max.z].map((z) => [x, y, z]));
        for (const c of corners)
          expect(far).toBeGreaterThanOrEqual(Math.hypot(...c.map((v, i) => v - position[i]!)) - 1e-6);
      };
      view.walk(pose([1500, 1600, 1500]));
      far();
      for (const position of [
        [1500, 15_000, 1501],
        [9000, 1500, 9000],
      ] as Vec3[]) {
        view.restore({ camera: "free", position, target: [1500, 1000, 1500], fov: 30, storeys: "all" });
        view.at(1);
        far();
      }
      handle.dispose();
    }
  });

  /** `polygonOffsetFactor` and `polygonOffsetUnits` of a node's faces, and the ground plane's. */
  function offsets(key: string): number[][] {
    const at = (m: Mesh) => {
      const mat = m.material as MeshLambertMaterial;
      return [mat.polygonOffsetFactor, mat.polygonOffsetUnits];
    };
    const node = last.scene?.children.find((o) => o.name === key)?.children.find((o) => o instanceof Mesh) as Mesh;
    return [at(node), at(ground())];
  }

  it("a small plan's replay and presets draw as before; the user's cameras draw the slab back", () => {
    const { handle, view } = mounted(EXAMPLE_FILES["courtyard-house.arch"] as string);
    const [before, apart] = [
      [
        [1, 4],
        [2, 16],
      ],
      [
        [2, 12],
        [3, 24],
      ],
    ];
    expect(offsets("L1/slab:slab")).toEqual(before);
    view.walk(pose([2000, 1600, 2000]));
    expect(offsets("L1/slab:slab")).toEqual(apart);
    view.preset("north");
    expect(offsets("L1/slab:slab")).toEqual(before);
    view.restore({ camera: "free", position: [0, 9000, 30_000], target: [0, 0, 0], fov: 30, storeys: "all" });
    view.at(1);
    expect(offsets("L1/slab:slab")).toEqual(apart);
    handle.seek(1);
    expect(offsets("L1/slab:slab")).toEqual(before);
    handle.dispose();
  });

  it("a wide site draws its lawn back in every frame", () => {
    const { handle, view } = mounted(LARGE_SITE);
    // The ground goes behind the longest stack: road and path on the lawn. The lawn stops at the house (RM9.557), so
    // the slab, with all three over it before, no longer makes that one longer.
    const apart = [
      [3, 24],
      [4, 32],
    ];
    expect(offsets("L1/outdoor:lawn")).toEqual(apart);
    view.preset("top");
    expect(offsets("L1/outdoor:lawn")).toEqual(apart);
    handle.dispose();
  });
});
