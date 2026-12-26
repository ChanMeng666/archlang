/** Articulate the settled preview only. The authored cuts, trim, replay and export mesh stay fixed. */
import { type Group, type Object3D, Vector3 } from "three";
import { clearLanding, landingStoreys } from "../scene3d/slab-height.js";
import type { Storey } from "../scene3d/build.js";
import type { Level, Opening, Pt } from "../scene3d/types.js";
import type { Mesh3D } from "../mesh/types.js";
import type { WalkPose } from "./walk.js";

const point = ([x, z]: Pt) => new Vector3(x / 1000, 0, z / 1000);
const axis = new Vector3(0, 1, 0);

interface Sash {
  windowKind?: string;
  hinge?: "left" | "right";
}
export function leafMotion(o: Opening, index: number, sash?: Sash) {
  const [a, b] = o.jambs.map(point) as [Vector3, Vector3];
  const leaf = o.leaves?.[index];
  if (leaf?.length === 3) {
    const pivot = point(leaf[0]);
    const start = point(leaf[1]).sub(pivot);
    const end = point(leaf[2]).sub(pivot);
    const angle = Math.atan2(start.clone().cross(end).y, start.dot(end));
    return (t: number) => ({ pivot, axis, angle: angle * t, slide: new Vector3() });
  }
  // The settled mesh has one sash. Tilt about the sill, slide along the jamb line
  // or turn at the specified jamb. A tilt-turn uses its turn setting.
  if (o.kind === "window" && sash?.windowKind !== "sliding") {
    const tilt = sash?.windowKind === "tilt";
    const right = sash?.hinge === "right";
    const axisOfRotation = tilt ? b.clone().sub(a).normalize() : axis;
    const angle = sash?.windowKind === "fixed" ? 0 : tilt ? Math.PI / 12 : ((right ? 1 : -1) * Math.PI) / 3;
    return (t: number) => ({ pivot: right ? b : a, axis: axisOfRotation, angle: t * angle, slide: new Vector3() });
  }
  // Each leaf of a `slide both` pair is half the doorway and leaves past its own jamb, the first past
  // the first (card RM9.431); any other door is one leaf and runs its whole width.
  const way = o.slide === "both" ? (index === 0 ? -0.5 : 0.5) : o.slide === "left" ? -1 : 1;
  const run = b.clone().sub(a).multiplyScalar(way);
  const lift = o.doorKind === "garage";
  return (t: number) => ({
    pivot: a,
    axis,
    angle: 0,
    slide: lift ? new Vector3(0, (t * (o.head - o.sill)) / 1000, 0) : run.clone().multiplyScalar(t),
  });
}

// Jambs are in micrometres. Cache the segment in the walker's millimetres.
function doorDistance(o: Opening) {
  const a = point(o.jambs[0]);
  const b = point(o.jambs[1]).sub(a);
  const lengthSq = Math.max(1, b.lengthSq());
  return (x: number, z: number) => {
    const dx = x - a.x,
      dz = z - a.z;
    const t = Math.min(1, Math.max(0, (dx * b.x + dz * b.z) / lengthSq));
    return Math.hypot(dx - t * b.x, dz - t * b.z);
  };
}

// A high landing can put the locator on the floor above. The stair, not the locator,
// identifies the door. Someone walking underneath cannot open it or hit its leaf.
function atDoor(pose: WalkPose, level: number, o: Opening): boolean {
  return o.on ? pose.stair?.from === level && pose.stair.id === o.on.stair : pose.level === level;
}

export function doorLeaves(mesh: Mesh3D, levels: Level[], nodes: Map<string, { g: Group }>, storeys: Storey[] = []) {
  const sashes = new Map<string, Sash>();
  for (const { ir, level } of storeys) {
    for (const el of ir.elements) if (el.kind === "window") sashes.set(level + "/window/" + el.id, el);
  }
  const panels = new Map<
    string,
    {
      level: number;
      o: Opening;
      distance: ReturnType<typeof doorDistance>;
      parts: { obj: Object3D; at: ReturnType<typeof leafMotion> }[];
      manual?: boolean;
      near: boolean;
      value: number;
      open: boolean;
    }
  >();
  const ids = new Map<string, string>();
  const blocked = new Set<Opening>();
  const openings = new Map(
    levels.flatMap((l, i) =>
      l.openings.map((o) => {
        if (o.on) {
          const [base, over] = landingStoreys(o, levels, i);
          if (mesh.blockedLandings?.[l.level] || !clearLanding(o, l, over, base)) blocked.add(o);
        }
        return [l.level + "/" + o.kind + "/" + o.id, o] as const;
      }),
    ),
  );
  for (const n of mesh.nodes) {
    if (n.kind !== "door" && n.kind !== "window") continue;
    const id = n.level + "/" + n.kind + "/" + n.id;
    const o = openings.get(id);
    const group = nodes.get(n.key)?.g;
    if (!o || !group) continue;
    ids.set(n.key, id);
    if (n.part && n.part !== "frame" && n.part !== "glass") continue;
    if (!panels.has(id))
      panels.set(id, { o, distance: doorDistance(o), level: n.level, parts: [], near: false, value: 0, open: false });
    for (const obj of group.children) {
      panels.get(id)!.parts.push({ obj, at: leafMotion(o, obj.userData.leaf ?? 0, sashes.get(id)) });
    }
  }
  let walking = false;
  function reset() {
    for (const p of panels.values()) {
      p.manual = undefined;
      p.near = p.open = false;
    }
  }
  function update(pose: WalkPose | undefined, auto: boolean, enabled: boolean, dt: number) {
    const leaving = walking && !pose;
    if (leaving || !enabled) reset();
    walking = !!pose;
    let moving = false,
      changed = false;
    for (const p of panels.values()) {
      if (pose && p.o.kind === "door") {
        const near =
          atDoor(pose, p.level, p.o) &&
          !blocked.has(p.o) &&
          p.distance(pose.position[0], pose.position[2]) < (p.near ? 2050 : 1550);
        if (p.near && !near && auto) p.manual = undefined;
        p.near = near;
      }
      p.open = p.manual ?? (auto && p.near);
      const end = Number(p.open);
      if (p.value === end) continue;
      changed = true;
      const step = leaving || !enabled ? 1 : dt / 420;
      p.value = p.open ? Math.min(1, p.value + step) : Math.max(0, p.value - step);
      moving ||= p.value !== end;
      const t = p.value * p.value * (3 - 2 * p.value);
      for (const { obj, at } of p.parts) {
        const { pivot, angle, slide, axis } = at(t);
        obj.setRotationFromAxisAngle(axis, angle);
        obj.position.copy(pivot).applyAxisAngle(axis, angle).negate().add(pivot).add(slide);
      }
    }
    return { moving, changed };
  }
  return {
    update,
    reset,
    toggle(key: string) {
      const id = ids.get(key) ?? "";
      const p = panels.get(id);
      if (!p) return;
      if (sashes.get(id)?.windowKind === "fixed") return p.o.id + " · Fixed window";
      p.manual = !p.open;
      return p.o.id + (p.manual ? " · Open" : " · Closed");
    },
    blocked(from: WalkPose, to: WalkPose, auto: boolean) {
      for (const p of panels.values()) {
        if (p.o.kind !== "door" || !atDoor(to, p.level, p.o) || p.open || (auto && p.manual !== false)) continue;
        const [x, , z] = from.position;
        const dx = to.position[0] - x,
          dz = to.position[2] - z;
        if (!dx && !dz) continue;
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 90));
        const before = p.distance(x, z);
        if (before >= 170 + Math.hypot(dx, dz)) continue;
        for (let i = 1; i <= steps; i++) {
          const d = p.distance(x + (dx * i) / steps, z + (dz * i) / steps);
          if (d < 170 && d < before) return true;
        }
      }
      return false;
    },
  };
}
