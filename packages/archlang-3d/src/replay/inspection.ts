/** Interactive inspection of the assembled scene. No changes to replay or export geometry. */
import {
  BufferGeometry,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from "three";
import type { Mesh3D, MeshNode } from "../mesh/types.js";
import { KIND_PALETTE } from "../materials.js";
import type { Box, Vec3 } from "./camera.js";
import { replayGeometry } from "./batches.js";
import { kept, type Section, sectionFaces } from "./section.js";

export interface InspectionState {
  hidden: ReadonlySet<string>;
  selected: ReadonlySet<string>;
  section?: Section;
}
export interface Sample {
  key: string;
  point: Vec3;
  snap: "Endpoint" | "Edge" | "Surface";
  /** The first opposing surface on the outward face normal, for a clear gap. */
  opposite?: Vec3;
}
export interface Inspection {
  apply(state?: InspectionState): void;
  pick(x: number, y: number, mode: "snap" | "face" | "gap" | "height"): Sample | undefined;
  focus(bounds: Box): void;
}

export function inspectionLayer(
  mesh: Mesh3D,
  scene: Scene,
  renderer: WebGLRenderer,
  camera: PerspectiveCamera,
  canvas: HTMLCanvasElement,
  solids: Mesh[],
  redraw: () => void,
  focus: (box: Box) => void,
) {
  const additions = new Group();
  scene.add(additions);
  const roofs: Mesh[] = [];
  const caps: Mesh[] = [];
  const slabs = new Set(mesh.nodes.filter((n) => n.kind === "slab").map((n) => n.key));
  const floors = new Set(mesh.nodes.filter((n) => n.kind === "floor").map((n) => n.key));
  const edges = new WeakMap<Mesh, Float32Array>();
  const ray = new Raycaster();
  const capMat = new MeshBasicMaterial({ color: 0x574b40, side: DoubleSide });
  const selectedMat = new MeshBasicMaterial({ color: 0xda503d, side: DoubleSide });
  const bounds = new WeakMap<MeshNode, Box>();
  let state: InspectionState | undefined;
  for (const obj of solids) {
    const key = obj.parent!.name;
    obj.name = key;
  }

  function makeRoofs() {
    for (const node of mesh.nodes) {
      if (node.kind !== "roof") continue;
      const { srgb, alpha } =
        KIND_PALETTE[node.part === "glass" ? "roof:glass" : node.part === "frame" ? "roof:frame" : "roof"];
      for (const shell of node.shells) {
        const geo = replayGeometry(shell.positions, shell.indices, 0);
        const roof = new Mesh(geo, new MeshLambertMaterial({ color: srgb, transparent: alpha < 1, opacity: alpha }));
        roof.name = node.key;
        additions.add(roof);
        roofs.push(roof);
      }
    }
  }

  function clearCaps() {
    for (const cap of caps) {
      additions.remove(cap);
      cap.geometry.dispose();
    }
    caps.length = 0;
  }
  let clipped: Section | undefined;
  let excluded = new Set<string>();
  function clip(cut?: Section) {
    if (!cut && !clipped) return;
    const hidden = state?.hidden;
    if (
      cut &&
      clipped &&
      cut.axis === clipped.axis &&
      cut.at === clipped.at &&
      cut.reverse === clipped.reverse &&
      hidden &&
      hidden.size === excluded.size &&
      [...excluded].every((key) => hidden.has(key))
    ) {
      // Selection changes only the highlight, never the intersection geometry.
      for (const cap of caps) cap.material = state?.selected.has(cap.name) ? selectedMat : capMat;
      return;
    }
    // The slider mutates its section in place.
    clipped = cut && { ...cut };
    excluded = new Set(cut && hidden);
    clearCaps();
    renderer.clippingPlanes = [];
    if (!cut) return;
    const { axis, at, reverse } = cut;
    const normal = new Vector3().setComponent(axis, reverse ? 1 : -1);
    // Include the cut face itself despite rounding in view space.
    renderer.clippingPlanes = [new Plane(normal, (reverse ? -at : at) + 0.1)];
    for (const node of mesh.nodes) {
      if (state?.hidden.has(node.key)) continue;
      let box = bounds.get(node);
      if (!box) {
        const lo: Vec3 = [Infinity, Infinity, Infinity],
          hi: Vec3 = [-Infinity, -Infinity, -Infinity];
        for (const { positions } of node.shells)
          for (let i = 0; i < positions.length; i++) {
            const j = i % 3,
              v = positions[i]! / 1000;
            lo[j] = Math.min(lo[j]!, v);
            hi[j] = Math.max(hi[j]!, v);
          }
        box = { lo, hi };
        bounds.set(node, box);
      }
      if (box.lo[axis] >= at || box.hi[axis] <= at) continue;
      const vertices: number[] = [];
      for (const shell of node.shells) sectionFaces(shell, cut, vertices);
      if (!vertices.length) continue;
      const geo = new BufferGeometry();
      geo.setAttribute("position", new Float32BufferAttribute(vertices, 3));
      const cap = new Mesh(geo, state?.selected.has(node.key) ? selectedMat : capMat);
      cap.name = node.key;
      additions.add(cap);
      caps.push(cap);
    }
  }

  // Use the same visible meshes and half-space for drawing, measuring and picking.
  function first() {
    const objects = solids.filter((m) => m.visible && m.parent?.visible);
    objects.push(...roofs.filter((m) => m.visible), ...caps);
    return ray.intersectObjects(objects, false).find((h) => kept(state?.section, h.point.toArray()));
  }
  const forward = new Vector3();
  function cameraRange() {
    // Clipping planes are perpendicular to the lens axis. Raycaster distances
    // are radial, so an off-centre ray travels further before hitting each one.
    const cosine = camera.getWorldDirection(forward).dot(ray.ray.direction);
    ray.near = camera.near / cosine;
    ray.far = camera.far / cosine;
  }
  function snap(obj: Mesh, x: number, y: number, surface: Vector3, normal: Vector3) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    let vertex: Vec3 | undefined, edge: Vec3 | undefined;
    let vd = 10,
      ed = 7;
    const distance = (p: Vector3) => {
      // The far edge of a thin finish can project closer to the pointer than
      // the visible edge. Restrict candidates to the face that the ray actually hit.
      if (Math.abs(p.dot(normal) - surface.dot(normal)) > 0.05) return Infinity;
      const q = p.clone().project(camera);
      if (Math.abs(q.z) > 1 || !kept(state?.section, p.toArray())) return Infinity;
      return Math.hypot(((q.x + 1) / 2 - x) * w, ((1 - q.y) / 2 - y) * h);
    };
    const a = new Vector3(),
      b = new Vector3(),
      nearest = new Vector3();
    // EdgesGeometry drops coplanar tessellation diagonals. Work in world space so
    // the position along an edge respects perspective, including at grazing angles.
    let list = edges.get(obj);
    if (!list) {
      const geo = new EdgesGeometry(obj.geometry, 15);
      list = geo.getAttribute("position").array as Float32Array;
      edges.set(obj, list);
      geo.dispose();
    }
    for (let i = 0; i < list.length; i += 6) {
      a.fromArray(list, i).applyMatrix4(obj.matrixWorld);
      b.fromArray(list, i + 3).applyMatrix4(obj.matrixWorld);
      for (const p of [a, b]) {
        const d = distance(p);
        if (d < vd) {
          vd = d;
          vertex = p.toArray();
        }
      }
      if (a.equals(b)) continue;
      ray.ray.distanceSqToSegment(a, b, undefined, nearest);
      const d = distance(nearest);
      if (d < ed) {
        ed = d;
        edge = nearest.toArray();
      }
    }
    for (const point of [vertex, edge]) {
      if (!point) continue;
      const to = new Vector3(...point).sub(camera.position);
      const dist = to.length();
      ray.set(camera.position, to.normalize());
      cameraRange();
      if ((first()?.distance ?? Infinity) >= dist - 0.5)
        return { point, snap: point === vertex ? ("Endpoint" as const) : ("Edge" as const) };
    }
  }

  const control: Inspection = {
    apply(next) {
      state = next;
      if (next && !roofs.length) makeRoofs();
      for (const roof of roofs) roof.visible = !!next && !next.hidden.has(roof.name);
      const highlight = (obj: Mesh) => {
        const mat = obj.material as MeshLambertMaterial;
        mat.emissive.setHex(next?.selected.has(obj.name) ? 0xc53516 : 0);
      };
      for (const obj of solids) highlight(obj);
      for (const roof of roofs) highlight(roof);
      clip(next?.section);
      redraw();
    },
    focus,
    pick(x, y, mode) {
      if (!state) return;
      ray.setFromCamera(new Vector2(2 * x - 1, 1 - 2 * y), camera);
      cameraRange();
      const hit = first();
      if (!hit) return;
      const key = hit.object.name;
      if (mode === "snap" && hit.face) {
        const snapped = snap(
          hit.object as Mesh,
          x,
          y,
          hit.point,
          hit.face.normal.clone().transformDirection(hit.object.matrixWorld),
        );
        if (snapped) return { key, ...snapped };
      }
      const sample: Sample = { key, point: hit.point.toArray(), snap: "Surface" };
      if (mode === "height") {
        if (!floors.has(key) || !hit.face || hit.face.normal.y < 0.99) return;
        ray.set(hit.point, new Vector3(0, 1, 0));
        ray.near = 0.1;
        ray.far = Infinity;
        // A hidden slab still determines the real overhead distance. Its matrix may
        // have gone stale while it was hidden during the replay's exploded phase.
        const overhead = solids.filter((m) => m.visible && slabs.has(m.name)).concat(roofs);
        for (const m of overhead) m.updateWorldMatrix(true, false);
        const above = ray.intersectObjects(overhead, false)[0];
        if (above) sample.opposite = above.point.toArray();
      }
      if (mode === "gap" && hit.face) {
        const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        if (normal.dot(ray.ray.direction) > 0) normal.negate();
        ray.set(hit.point, normal);
        ray.near = 0.1;
        ray.far = Infinity;
        const other = first();
        if (other) sample.opposite = other.point.toArray();
      }
      return sample;
    },
  };
  return {
    control,
    get active() {
      return !!state;
    },
    hidden: (key: string) => state?.hidden.has(key),
    dispose() {
      clearCaps();
      capMat.dispose();
      selectedMat.dispose();
      for (const roof of roofs) {
        roof.geometry.dispose();
        (roof.material as MeshLambertMaterial).dispose();
      }
      scene.remove(additions);
    },
  };
}
