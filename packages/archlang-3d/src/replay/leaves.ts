/** Articulate the settled preview only. The authored cuts, trim, replay and export mesh stay fixed. */
import { type Group, type Object3D, Vector3 } from "three";
import { clearLanding, landingStoreys } from "../scene3d/slab-height.js";
import type { Storey } from "../scene3d/build.js";
import type { Level, Opening, Pt } from "../scene3d/types.js";
import { intoRoom, liftPoses, liftSections } from "../mesh/door-lift.js";
import type { Mesh3D, MeshNode } from "../mesh/types.js";
import type { WalkPose } from "./walk.js";

const point = ([x, z]: Pt) => new Vector3(x / 1000, 0, z / 1000);
const axis = new Vector3(0, 1, 0);

/** The jambs, moved across the wall to where the opening's `frame` stands. */
function jambLine({ jambs, frame }: Opening): [Pt, Pt] {
  if (!frame) return jambs;
  const [a, b] = jambs;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const by = frame.offset / (Math.hypot(dx, dy) || 1);
  return [
    [a[0] - dy * by, a[1] + dx * by],
    [b[0] - dy * by, b[1] + dx * by],
  ];
}

interface Sash {
  windowKind?: string;
  hinge?: "left" | "right";
}
export function leafMotion(o: Opening, index: number, sash?: Sash) {
  const [a, b] = jambLine(o).map(point) as [Vector3, Vector3];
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
  // The four panels of a `glazed_sliding` pair are one node of glass and one of frame, and are not opened yet.
  const shut = o.doorKind === "glazed_sliding" && o.slide === "both";
  // Each leaf of a `slide both` pair is half the doorway and leaves past its own jamb, the first past
  // the first (card RM9.431); any other door is one leaf and runs its whole width.
  const way = shut ? 0 : o.slide === "both" ? (index === 0 ? -0.5 : 0.5) : o.slide === "left" ? -1 : 1;
  const run = b.clone().sub(a).multiplyScalar(way);
  const lift = o.doorKind === "garage";
  return (t: number) => ({
    pivot: a,
    axis,
    angle: 0,
    slide: lift ? new Vector3(0, (t * (o.head - o.sill)) / 1000, 0) : run.clone().multiplyScalar(t),
  });
}

/**
 * A section of the panel of a door that writes `lift` (card RM9.340), along the path `mesh/door-lift.ts` gives.
 * Heights are over the panel's foot, where the node's group stands. `thickness` is the host wall's, µm.
 */
export function sectionMotion(
  o: Opening,
  index: number,
  thickness: number,
): (t: number) => ReturnType<ReturnType<typeof leafMotion>> & { share?: number } {
  const sections = liftSections(o) ?? [];
  const foot = sections[index]?.[0] ?? 0;
  const [nx, nz] = intoRoom(o);
  const into = new Vector3(nx, 0, nz);
  // Turning by a positive angle about this axis brings the top into the room.
  const hinge = new Vector3().crossVectors(axis, into);
  const closed = liftPoses(o, sections, thickness, 0)[index]?.into ?? 0;
  const pivot = point(o.jambs[0]).addScaledVector(into, closed / 1000);
  pivot.y = foot / 1000;
  return (t) => {
    const pose = liftPoses(o, sections, thickness, t)[index] ?? { into: closed, up: foot, tilt: 0, share: 1 };
    const slide = into.clone().multiplyScalar((pose.into - closed) / 1000);
    slide.y = (pose.up - foot) / 1000;
    return { pivot, axis: hinge, angle: pose.tilt, slide, share: pose.share };
  };
}

/**
 * How many indices each leaf of a door has, where it is drawn as an object a leaf: a pair, whose two leave past their
 * own jambs, and the sections of a `lift` door's panel. `undefined`: the node is one object.
 */
export function leafRuns(n: Pick<MeshNode, "kind" | "part" | "shells">): number[] | undefined {
  return n.kind === "door" && !n.part && n.shells.length > 1 ? n.shells.map((s) => s.indices.length) : undefined;
}

/** Draw a node's leaves in `g`, one after the other as `runs` counts them: `add` draws a run, and what it adds is that leaf's. */
export function addLeaves(
  g: Group,
  indices: readonly number[],
  runs: readonly number[],
  add: (run: number[]) => void,
): void {
  let from = 0;
  for (const [leaf, count] of runs.entries()) {
    const start = g.children.length;
    add(indices.slice(from, from + count));
    for (const part of g.children.slice(start)) part.userData.leaf = leaf;
    from += count;
  }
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
      parts: { obj: Object3D; at: ReturnType<typeof sectionMotion> }[];
      manual?: boolean;
      near: boolean;
      value: number;
      open: boolean;
    }
  >();
  const ids = new Map<string, string>();
  const thickness = new Map(levels.flatMap((l) => l.walls.map((w) => [l.level + "/" + w.id, w.thickness] as const)));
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
      const leaf = obj.userData.leaf ?? 0;
      const at = o.lift
        ? sectionMotion(o, leaf, thickness.get(n.level + "/" + o.host) ?? 0)
        : leafMotion(o, leaf, sashes.get(id));
      panels.get(id)!.parts.push({ obj, at });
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
        const { pivot, angle, slide, axis, share } = at(t);
        obj.setRotationFromAxisAngle(axis, angle);
        obj.position.copy(pivot);
        if (share !== undefined) {
          obj.scale.y = share;
          obj.position.y *= share;
        }
        obj.position.applyAxisAngle(axis, angle).negate().add(pivot).add(slide);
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
