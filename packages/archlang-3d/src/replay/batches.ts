/** Combine settled opaque surfaces during slow camera moves. Picking still uses the original objects. */
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LineSegments,
  type LineBasicMaterial,
  Mesh,
  type MeshLambertMaterial,
  type Scene,
} from "three";
import { shadedGeometry } from "../materials.js";
import type { ReplayNode } from "./payload.js";

/** Build a draw buffer in the node's local vertical frame, retaining the world X/Z for plan UVs. */
export function replayGeometry(positions: readonly number[], indices: readonly number[], base: number) {
  const draw = shadedGeometry(positions, indices);
  const pos = new Float32Array(draw.positions.length);
  for (let i = 0; i < pos.length; i++) pos[i] = draw.positions[i]! / 1000 - (i % 3 === 1 ? base : 0);
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  geo.setAttribute("normal", new BufferAttribute(new Float32Array(draw.normals), 3));
  geo.setIndex(draw.indices);
  return geo;
}

type Part = Mesh<BufferGeometry, MeshLambertMaterial> | LineSegments<BufferGeometry, LineBasicMaterial>;

// Only the replay's static, fully raised primitives can share a draw. Keep materials
// (including texture UVs and depth bias) and limit the loss of frustum culling.
export function motionBatches(scene: Scene, groups: Map<string, { g: Group }>, nodes: ReplayNode[]) {
  const buckets = new Map<string, Part[]>();
  for (const n of nodes) {
    if ((n.kind === "door" || n.kind === "window") && (!n.part || n.part === "frame" || n.part === "glass")) continue;
    const g = groups.get(n.key)?.g;
    if (!g?.visible || g.scale.y !== 1) continue;
    for (const part of g.children) {
      if (!(part instanceof LineSegments || part instanceof Mesh) || !part.visible) continue;
      const mat = part.material;
      if (!mat.visible || mat.transparent) continue;
      const geo = part.geometry;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const center = geo.boundingSphere!.center;
      const key = [
        mat.type,
        mat.color.r,
        mat.color.g,
        mat.color.b,
        !!geo.attributes.normal,
        mat.map?.id,
        mat.polygonOffsetUnits,
        mat.userData.stackLevel,
        part.castShadow,
        part.receiveShadow,
        Math.floor(center.x / 6000),
        Math.floor((center.y + g.position.y) / 3200),
        Math.floor(center.z / 6000),
      ].join("/");
      const parts = buckets.get(key) ?? [];
      parts.push(part);
      buckets.set(key, parts);
    }
  }
  const merged = new Group();
  const originals: Part[] = [];
  let budget = 300_000;
  for (const parts of buckets.values()) {
    if (parts.length < 3) continue;
    const count = parts.reduce((n, p) => n + (p.geometry.index?.count ?? p.geometry.getAttribute("position").count), 0);
    if (count > budget) continue;
    budget -= count;
    const first = parts[0]!;
    const positions = new BufferAttribute(new Float32Array(3 * count), 3);
    const normals = first.geometry.attributes.normal ? new BufferAttribute(new Float32Array(3 * count), 3) : undefined;
    const uv = first.material.map ? new BufferAttribute(new Float32Array(2 * count), 2) : undefined;
    let at = 0;
    for (const part of parts) {
      const { index, attributes } = part.geometry;
      const p = attributes.position!;
      const y = part.parent!.position.y;
      const size = index?.count ?? p.count;
      for (let i = 0; i < size; i++) {
        const j = index ? index.getX(i) : i;
        positions.setXYZ(at, p.getX(j), p.getY(j) + y, p.getZ(j));
        if (normals) {
          const normal = attributes.normal!;
          normals.setXYZ(at, normal.getX(j), normal.getY(j), normal.getZ(j));
        }
        if (uv) uv.setXY(at, attributes.uv!.getX(j), attributes.uv!.getY(j));
        at++;
      }
      originals.push(part);
    }
    const geo = new BufferGeometry().setAttribute("position", positions);
    if (normals) geo.setAttribute("normal", normals);
    if (uv) geo.setAttribute("uv", uv);
    const batch = first instanceof Mesh ? new Mesh(geo, first.material) : new LineSegments(geo, first.material);
    batch.castShadow = first.castShadow;
    batch.receiveShadow = first.receiveShadow;
    merged.add(batch);
  }
  merged.visible = false;
  scene.add(merged);
  return {
    show(active: boolean) {
      for (const part of originals) part.visible = !active;
      merged.visible = active;
    },
    dispose() {
      merged.removeFromParent();
      for (const part of merged.children) (part as Part).geometry.dispose();
    },
  };
}
