import { describe, expect, it } from "vitest";
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Texture,
  type WebGLRenderer,
} from "three";
import { prism, rect } from "../src/mesh/extrude.js";
import type { Mesh3D } from "../src/mesh/types.js";
import { motionBatches } from "../src/replay/batches.js";
import { inspectionLayer } from "../src/replay/inspection.js";
import type { Section } from "../src/replay/section.js";

describe("interactive rendering", () => {
  it("combines only matching opaque, stationary geometry and returns ownership to the scene", () => {
    const scene = new Scene();
    const groups = new Map<string, { g: Group }>();
    const map = new Texture();
    const parts: Mesh[] = [];
    const nodes = ["wall", "wall", "wall", "door", "window", "wall", "wall", "wall"].map((kind, i) => {
      const key = String(i);
      const g = new Group();
      g.position.y = 100 + i;
      const part = new Mesh(
        new BoxGeometry(4, 4, 4),
        new MeshLambertMaterial({ map, transparent: i === 5, color: i === 6 ? 0xff0000 : 0xffffff }),
      );
      g.add(part);
      g.visible = i !== 7;
      parts.push(part);
      scene.add(g);
      groups.set(key, { g });
      return { key, kind, positions: [], indices: [] };
    });
    const batches = motionBatches(scene, groups, nodes);
    const combined = scene.children.at(-1)!;
    expect(combined.children).toHaveLength(1);
    const mesh = combined.children[0] as Mesh;
    expect(mesh.geometry.attributes.position!.count).toBe(3 * 36);
    expect(mesh.geometry.attributes.uv!.count).toBe(3 * 36);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox!.min.y).toBe(98);
    expect(mesh.geometry.boundingBox!.max.y).toBe(104);
    batches.show(true);
    expect(parts.map((p) => p.visible)).toEqual([false, false, false, true, true, true, true, true]);
    batches.show(false);
    expect(parts.every((p) => p.visible)).toBe(true);
    expect(combined.visible).toBe(false);
    let released = false;
    mesh.geometry.addEventListener("dispose", () => {
      released = true;
    });
    batches.dispose();
    expect(released).toBe(true);
    expect(combined.parent).toBeNull();
  });

  it("picks to the corners of the lens and reuses section faces until the cut or visibility changes", () => {
    const mesh: Mesh3D = {
      version: 0,
      kind: "mesh3d",
      name: "Test",
      assumptions: [],
      nodes: [
        {
          key: "wall",
          kind: "wall",
          stage: "walls",
          id: "wall",
          level: 1,
          order: 0,
          extras: {},
          shells: [prism(rect(0, 0, 100000, 100000), 0, 100000)!],
        },
      ],
    };
    const scene = new Scene();
    const camera = new PerspectiveCamera(90, 1, 1, 10);
    const wall = new Mesh(new PlaneGeometry(30, 30), new MeshLambertMaterial());
    wall.position.z = -9;
    const g = new Group();
    g.name = "wall";
    scene.add(g.add(wall));
    scene.updateMatrixWorld();
    const inspector = inspectionLayer(
      mesh,
      scene,
      {} as WebGLRenderer,
      camera,
      {} as HTMLCanvasElement,
      [wall],
      () => {},
      () => {},
    );
    const { apply, pick } = inspector.control;
    const hidden = new Set<string>();
    const selected = new Set<string>();
    apply({ hidden, selected });
    expect(pick(0.95, 0.5, "face")?.key).toBe("wall");
    wall.position.z = -0.9;
    scene.updateMatrixWorld();
    expect(pick(0.95, 0.5, "face")).toBeUndefined();
    const section: Section = { axis: 1, at: 50, reverse: false };
    apply({ hidden, selected, section });
    const additions = scene.children.at(-1)!;
    const cap = additions.children[0] as Mesh;
    const original = cap.material;
    selected.add("wall");
    apply({ hidden, selected, section });
    expect(additions.children[0]).toBe(cap);
    expect(cap.material).not.toBe(original);
    section.at = 25;
    apply({ hidden, selected, section });
    expect(additions.children[0]).not.toBe(cap);
    hidden.add("wall");
    apply({ hidden, selected, section });
    expect(additions.children).toHaveLength(0);
    inspector.dispose();
  });
});
