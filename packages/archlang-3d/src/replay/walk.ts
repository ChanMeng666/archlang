/**
 * Eye-level navigation through a settled building. Collision and room queries use Scene3D's
 * plan polygons (µm). Only the camera and the distances its host asks for are in mm.
 */
import { DEFAULT_RULESET } from "@chanmeng666/archlang";
import type { Mesh3D } from "../mesh/types.js";
import { where } from "../mesh/extrude.js";
import { standsOn } from "../mesh/island.js";
import { rectPolygon } from "../mesh/slab.js";
import { clearLanding, landingStoreys, slabBottom, slabOutline } from "../scene3d/slab-height.js";
import { STAIR_DETAIL, stairRisers, winderSlabDepth } from "../mesh/stair.js";
import { climbsFromLower, stopAbove } from "../mesh/stair-climb.js";
import { fromBelow, threshold, WALK_RADIUS_UM as RADIUS } from "../scene3d/landing-doors.js";
import type { Level, Opening, Polygon, Pt, Ring3, Stair } from "../scene3d/types.js";
import type { Vec3 } from "./camera.js";
import { type OutdoorFloor, outdoorFloor } from "./walk-outdoors.js";
import { stairPath } from "./walk-stair.js";

/** Radians: yaw 0 looks along −Z, positive turns right. Positive pitch looks up. */
export interface WalkPose {
  position: Vec3;
  yaw: number;
  pitch: number;
  /** Vertical field of view in degrees. Omit for automatic framing. */
  fov?: number;
  /** Nearest storey for the locator. The same stair id may occur on several storeys. */
  level: number;
  stair?: { id: string; from: number; to: number };
}

export interface WalkStop {
  /** Interior label anchor in plan mm, independent of the viewpoint near the edge. */
  label: [number, number];
  /** A storey with walls but no named rooms can still have a place to stand. */
  room: string | null;
  pose: WalkPose;
}

export interface WalkFloor {
  level: Level;
  stairs: Stair[];
  entrances: {
    target: number;
    id: string;
    pose: WalkPose;
    label: { x: number; z: number };
    turns: { x: number; z: number }[];
  }[];
  /** Slab and rooms in plan millimetres. The route search sizes its grid from this extent. */
  extent: { x: number; z: number; width: number; depth: number };
  /** Dry outdoor tops at floor level, in µm, for the locator when a mesh was supplied. */
  outdoorFaces?: () => Iterable<Ring3>;
  /** If clipping left gaps in the map, the full extent of candidate dry tops in µm. */
  outdoorOmission?: OutdoorFloor["omitted"];
  /** The same barriers the locator draws, in plan coordinates (µm). */
  barriers: Polygon[];
  /** Full outlines for the locator where part or all of a landing clears the walk. */
  overheadLandings?: Polygon[];
  furniture: Polygon[];
  stops: WalkStop[];
  start?: WalkStop;
  roomAt: (position: Vec3) => string | null;
  /** Place the eye on this storey if the point is clear (initial placement or an edit). */
  place: (x: number, z: number, yaw: number, pitch: number) => WalkPose | undefined;
  /** Swept disk between two valid, stationary points on this storey. */
  clearPath: (a: Vec3, b: Vec3) => boolean;
  /** Revalidate a position after an edit or a lost graphics context, including mid-flight. */
  resume: (pose: WalkPose) => WalkPose | undefined;
  /** Scale the walking speed to the available room, especially on stairs. */
  pace: (pose: WalkPose) => number;
  guide: (pose: WalkPose, ascending?: boolean) => { ascending: boolean; yaw: number } | undefined;
  /** Distances in the visitor's horizontal frame, independent of pitch. */
  move: (pose: WalkPose, forward: number, right: number) => WalkPose;
}

const MM = 1000;
const START_CLEARANCE = 750 * MM;

function inside(p: Pt, poly: Polygon): boolean {
  return where(p, poly.outer) !== false && !poly.holes?.some((h) => where(p, h) !== false);
}

/** Squared distance to the closest edge, including the re-entrant corners of a concave wall. */
function edgeDistance2([x, y]: Pt, ring: Ring3): number {
  let best = Infinity;
  let a = ring[ring.length - 1]!;
  for (const b of ring) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, (x - a[0] - t * dx) ** 2 + (y - a[1] - t * dy) ** 2);
    a = b;
  }
  return best;
}

function bounds(ring: Ring3) {
  if (!ring.length) return { left: 0, right: 0, top: 0, bottom: 0 };
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const [x, y] of ring) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom };
}

function barriersOf(level: Level, eyeHeight: number, extra: Stair[], riseOf: (s: Stair) => number) {
  // The joined wall bodies already have the real door and passage cuts, including on arcs.
  // Close the other cuts again. A window is not a passage, even when its sill is low.
  const blocks: Polygon[] = [];
  const lintels = new Map<Ring3, number>();
  const overheadLandings: Polygon[] = [];
  for (const o of level.openings)
    if (o.kind === "window" || o.sill > 0 || fromBelow(o) || o.head <= eyeHeight * MM) {
      blocks.push({ outer: o.cut });
      // A second leaf's low passage can clear the eye on the landing even
      // though it must still block someone standing on the upper floor.
      if (o.kind === "opening" && !fromBelow(o) && o.sill === 0) lintels.set(o.cut, level.elevation + o.head);
    }
  const footprint = ({ at: [x, y], size: { w, h } }: { at: Pt; size: { w: number; h: number } }) =>
    rectPolygon([x, y, x + w, y + h]);
  for (const box of level.columns) blocks.push(footprint(box));
  const solidCount = blocks.length;
  for (const box of level.voids) blocks.push(footprint(box));
  // Core's public roof-arrival default matches its internal STAIR_HEADROOM_MM under a flight.
  // Older cores without the field keep the landing solid. Lowering the eye cannot lower the limit.
  const required = Math.max(eyeHeight, DEFAULT_RULESET.stairHeadroomMm ?? Infinity) * MM;
  function blockStair(stair: Stair, fromHere: boolean) {
    const { flights, landings } = stair;
    const rise = riseOf(stair);
    for (const part of flights ?? [stair.box]) blocks.push(footprint(part));
    if (!landings?.length) return;
    // Upstairs the landing still guards the well. Without a known climb there is no
    // underside to clear, so keep the old solid footprint there too.
    if (!fromHere || !flights?.length || !(rise > 0)) {
      for (const landing of landings) blocks.push(footprint(landing));
      return;
    }
    // Measure from the finish where stairDetail starts the climb, so its offset cancels.
    const risers = stairRisers(flights, landings);
    const below = STAIR_DETAIL.below(rise / risers / MM) * MM;
    let climbed = 0;
    for (const [i, landing] of landings.entries()) {
      const flight = flights[i];
      if (!flight || (!flights[i + 1] && !landing.exit)) {
        blocks.push(footprint(landing));
        continue;
      }
      climbed += flight.treads + 1;
      const steps = landing.winders;
      const depth = steps?.length ? winderSlabDepth(rise, risers, below) : below;
      const low = (k: number) => Math.round((rise * k) / risers) - depth < required;
      const last = climbed + Math.max(0, (steps?.length ?? 1) - 1);
      // A wholly low turn keeps one rectangle. Only a turn straddling the threshold
      // needs the drawing's individual rings, in climbing order.
      if (low(last)) blocks.push(footprint(landing));
      else {
        overheadLandings.push(footprint(landing));
        if (steps) {
          for (let j = 0; j < steps.length && low(climbed + j); j++) blocks.push({ outer: steps[j]! });
        }
      }
      climbed = last;
    }
  }
  for (const stair of level.stairs) blockStair(stair, stair.dir === "up");
  // A borrowed down stair starts here. A borrowed up stair ends here.
  for (const stair of extra) blockStair(stair, stair.dir === "down");
  return { barriers: blocks, solidCount, overheadLandings, lintels };
}

function floorData(level: Level, extra: Stair[], height: number, rise: (s: Stair) => number, mesh?: Mesh3D) {
  const eyeHeight = Math.min(height, Math.max(level.storeyHeight / MM - 300, 0), (level.storeyHeight / MM) * 0.88);
  const eye = level.elevation / MM + eyeHeight;
  const { barriers, solidCount, overheadLandings, lintels } = barriersOf(level, eyeHeight, extra, rise);
  // A garden wall on a lower ground has no slab under it, nor has a yard it closes (card RM9.557).
  const slab = slabOutline(level, mesh);
  const support = [...slab, ...level.floors.map((f) => f.polygon.outer)];
  const { left, top, right, bottom } = bounds(support.flat());
  const extent = { x: left / MM, z: top / MM, width: (right - left) / MM, depth: (bottom - top) / MM };
  // An island built as a plain box (card RM9.1049) has no stools, and fills its outline's box.
  const boxes = new Set(
    mesh?.nodes.flatMap((n) =>
      n.kind === "furniture" && n.level === level.level && n.extras.asset === "greybox" ? [n.id] : [],
    ),
  );
  const furniture = level.furniture
    .filter((f) => f.asset !== "t0:rug")
    .flatMap((f) => standsOn(boxes.has(f.id) ? { ...f, seating: undefined } : f));
  const blocks = [...level.walls.flatMap((wall) => wall.body), ...furniture, ...barriers].map((poly) => ({
    ...bounds(poly.outer),
    poly,
  }));
  const solids = blocks.slice(0, blocks.length - barriers.length + solidCount);
  const voids = barriers.slice(solidCount, solidCount + level.voids.length);
  const voidAt = (p: Pt) => voids.some((poly) => inside(p, poly));
  const inRoom = (p: Pt) => level.floors.some((f) => inside(p, f.polygon));
  const onSlab = (p: Pt) => slab.some((r) => where(p, r) !== false);

  // Out on a terrace or a balcony level with the floor, as the displayed mesh builds it (card RM9.584), and in a yard
  // within the walls, which the slab's outline takes in. In a room nothing is added.
  const out = mesh && outdoorFloor(level, mesh);
  const guards = (out?.guards ?? []).map((poly) => ({ ...bounds(poly.outer), poly }));
  const stands = (p: Pt) =>
    inRoom(p) ||
    (out ? (onSlab(p) ? !out.shut(p) : out.under(p)) && clearance2(p, RADIUS, guards) >= RADIUS ** 2 : onSlab(p));
  /** Whether a floor is there, to stand on or not: a climb from below does not go through it. */
  const floored = (p: Pt) => inRoom(p) || onSlab(p) || !!out?.laid(p);

  // Box rejection is only a broad phase. The disk must clear the actual solid, including
  // the inside of a closed wall loop (a hole in the wall polygon).
  function clearance2(p: Pt, radius: number, obstacles = blocks, passage?: Ring3, landingEye?: number): number {
    let distance = radius ** 2;
    const [x, y] = p;
    for (const b of obstacles) {
      if (b.poly.outer === passage) continue;
      if (landingEye !== undefined && landingEye < (lintels.get(b.poly.outer) ?? -Infinity)) continue;
      if (x < b.left - radius || x > b.right + radius || y < b.top - radius || y > b.bottom + radius) continue;
      if (inside(p, b.poly)) return 0;
      distance = Math.min(distance, edgeDistance2(p, b.poly.outer));
      for (const h of b.poly.holes ?? []) distance = Math.min(distance, edgeDistance2(p, h));
      if (distance < RADIUS ** 2) break;
    }
    return distance;
  }

  function place(x: number, z: number, yaw: number, pitch: number): WalkPose | undefined {
    const p: Pt = [x * MM, z * MM];
    if (stands(p) && clearance2(p, RADIUS) >= RADIUS ** 2)
      return { position: [x, eye, z], yaw, pitch, level: level.level };
  }

  function clearPath(a: Vec3, b: Vec3) {
    const x = a[0] * MM,
      z = a[2] * MM,
      u = b[0] * MM,
      v = b[2] * MM;
    const dx = u - x,
      dz = v - z;
    const length2 = dx * dx + dz * dz;
    if (!length2) return true;
    const samples = Math.ceil(Math.sqrt(length2) / (RADIUS / 2));
    if (samples > 1024) return false;
    const minX = Math.min(x, u) - RADIUS,
      maxX = Math.max(x, u) + RADIUS;
    const minZ = Math.min(z, v) - RADIUS,
      maxZ = Math.max(z, v) + RADIUS;
    // The endpoints already clear every edge. Check the other two cases exactly:
    // an edge crosses the centre line or a corner comes within the body radius.
    function hits(ring: Ring3) {
      let prev = ring[ring.length - 1]!;
      for (const p of ring) {
        const rx = p[0] - x,
          rz = p[1] - z;
        const t = (rx * dx + rz * dz) / length2;
        if (t > 0 && t < 1 && (rx - t * dx) ** 2 + (rz - t * dz) ** 2 < RADIUS ** 2) return true;
        const ex = prev[0] - p[0],
          ez = prev[1] - p[1];
        const det = dx * ez - dz * ex;
        if (det !== 0) {
          const s = (rx * ez - rz * ex) / det,
            k = (rx * dz - rz * dx) / det;
          if (s >= 0 && s <= 1 && k >= 0 && k <= 1) return true;
        }
        prev = p;
      }
      return false;
    }
    for (const block of blocks) {
      if (block.left > maxX || block.right < minX || block.top > maxZ || block.bottom < minZ) continue;
      if (hits(block.poly.outer) || block.poly.holes?.some(hits)) return false;
    }
    for (let i = 1; i < samples; i++) if (!stands([x + (dx * i) / samples, z + (dz * i) / samples])) return false;
    return true;
  }

  // Sample the actual room, including small or irregular rooms. Prefer a little space all
  // around the eye, then look across the room toward a distant interior point. Sampling is
  // bounded independently of the plan's dimensions and happens only on entry.
  function stopIn(poly: Polygon, room: string | null): WalkStop | undefined {
    const { left, right, top, bottom } = bounds(poly.outer);
    let best = -1;
    let from: Pt | undefined;
    const targets: Pt[] = [];
    for (let j = 15; j > 0; j--) {
      for (let i = 1; i < 16; i++) {
        const p: Pt = [left + ((right - left) * i) / 16, top + ((bottom - top) * j) / 16];
        if (!inside(p, poly) || !stands(p)) continue;
        targets.push(p);
        // Prefer the far side facing into the room. After 75 cm of clearance there is
        // little gain in moving closer to the middle and losing the foreground.
        if (best === START_CLEARANCE ** 2) continue;
        const score = clearance2(p, START_CLEARANCE);
        if (score >= RADIUS ** 2 && score > best) {
          best = score;
          from = p;
        }
      }
    }
    if (!from) return;
    let anchor = from;
    let deepest = -1;
    for (const p of targets) {
      if (voidAt(p)) continue;
      let space = edgeDistance2(p, poly.outer);
      for (const hole of voids) space = Math.min(space, edgeDistance2(p, hole.outer));
      for (const hole of poly.holes ?? []) space = Math.min(space, edgeDistance2(p, hole));
      if (space > deepest) {
        deepest = space;
        anchor = p;
      }
    }
    const [x, y] = from;
    let yaw = 0;
    let longest = 0;
    for (const [tx, ty] of targets) {
      const dx = tx - x;
      const dy = ty - y;
      const distance = dx * dx + dy * dy;
      if (distance > longest && [0.25, 0.5, 0.75].every((k) => inside([x + dx * k, y + dy * k], poly))) {
        longest = distance;
        yaw = Math.atan2(dx, -dy);
      }
    }
    return {
      room,
      label: [anchor[0] / MM, anchor[1] / MM],
      pose: { position: [x / MM, eye, y / MM], yaw, pitch: -0.16, level: level.level },
    };
  }

  const stops = level.floors.flatMap((f) => stopIn(f.polygon, f.id) ?? []);
  if (!stops.length) {
    for (const outer of slab) {
      const fallback = stopIn({ outer }, null);
      if (fallback) {
        stops.push(fallback);
        break;
      }
    }
  }
  const living = level.floors.find((f) => f.uses?.includes("living"));
  return {
    level,
    eye,
    pace({ position: [x, , z], stair }: WalkPose) {
      if (stair) return 0.58;
      const gap = Math.sqrt(clearance2([x * MM, z * MM], START_CLEARANCE));
      return 0.58 + 0.42 * Math.max(0, (gap - RADIUS) / (START_CLEARANCE - RADIUS));
    },
    floored,
    stands,
    clearPath,
    voidAt,
    clear: (p: Pt, passage?: Ring3, landingEye?: number) =>
      clearance2(p, RADIUS, solids, passage, landingEye) >= RADIUS ** 2,
    extent,
    ...(out ? { outdoorFaces: out.faces, outdoorOmission: out.omitted } : {}),
    barriers,
    overheadLandings,
    furniture,
    stops,
    start: stops.find((s) => s.room === living?.id) ?? stops[0],
    place,
    roomAt: ([x, , z]: Vec3) => level.floors.find((f) => inside([x * MM, z * MM], f.polygon))?.id ?? null,
  };
}

/** The only extra support is the threshold, with a radius on each side of the wall. A visitor on either floor still meets a solid barrier. */
function passages(levels: readonly Level[], i: number) {
  const lower = levels[i] as Level;
  const byStair = new Map<
    string,
    Array<{ door: Opening; above?: Ring3; base: Level; over: Level; cut: Ring3; admits: (p: Pt) => boolean }>
  >();
  if (!lower.openings.some((o) => o.on)) return byStair;
  // The cuts doors of storeys below make in a storey's walls, by door: read once a storey, however many doors.
  const cutsIn = new Map<Level, Map<string, Ring3>>();
  const slotIn = (lv: Level, id: string): Ring3 | undefined => {
    let cuts = cutsIn.get(lv);
    if (!cuts) {
      cuts = new Map(lv.openings.filter(fromBelow).map((o) => [o.source.id, o.cut]));
      cutsIn.set(lv, cuts);
    }
    return cuts.get(id);
  };
  const stairs = new Map(lower.stairs.map((s) => [s.id, s]));
  for (const door of lower.openings) {
    const {
      on,
      jambs: [a, b],
    } = door;
    // The storey the doorway starts in, and the one over it: further up where the stair climbs past storeys.
    const [base, over] = landingStoreys(door, levels, i);
    if (!on || !base || !over || !clearLanding(door, lower, over, base)) continue;
    const landing = stairs.get(on.stair)?.landings?.[on.landing - 1];
    if (!landing) continue;
    const along = a[0] === b[0] ? 1 : 0;
    const across = along === 0 ? 1 : 0;
    const lo = Math.min(a[along], b[along]) + RADIUS;
    const hi = Math.max(a[along], b[along]) - RADIUS;
    const slot = slotIn(over, door.id);
    const band = threshold(door, landing, slot);
    const left = band[across] - RADIUS;
    const right = band[across === 0 ? 2 : 3] + RADIUS;
    const admits = (p: Pt) => p[along] >= lo && p[along] <= hi && p[across] >= left && p[across] <= right;
    const list = byStair.get(on.stair) ?? [];
    list.push({
      door,
      above: slot,
      base,
      over,
      cut: (base === lower ? undefined : slotIn(base, door.id)) ?? door.cut,
      admits,
    });
    byStair.set(on.stair, list);
  }
  return byStair;
}

/** Pair the same climbs as the mesh. Each up flight is built once, to the storey the core has it
 * climb to (`Stair.climb`, card RM9.576: it passes a storey that draws no stair of its id), as is a
 * down flight on the storey above that no climb from below arrives at. Pass the displayed
 * mesh to respect threshold cuts refused while building its slabs or finishes, and to let the visitor out onto the
 * outdoor surfaces it lays level with a storey's floor. */
export function walkBuilding(levels: readonly Level[], height = 1600, mesh?: Mesh3D): WalkFloor[] {
  const ordered = [...levels].sort((a, b) => a.elevation - b.elevation);
  const links = ordered.flatMap((lower, i) => {
    const next = ordered[i + 1];
    if (!next || next.elevation <= lower.elevation) return [];
    const up = lower.stairs.filter((s) => s.dir === "up");
    const down = next.stairs.filter(
      (s) => s.dir === "down" && !up.some((t) => t.id === s.id) && !climbsFromLower(ordered, i, s.id),
    );
    const blocked = mesh?.blockedLandings?.[lower.level];
    const doors = new Map<Level, ReturnType<typeof passages>>();
    return [...up, ...down].flatMap((s) => {
      const top = s.dir === "up" ? stopAbove(ordered, i, s.id) : undefined;
      const upper = top === undefined ? next : (ordered[top] as Level);
      if (!s.flights?.length || upper.elevation <= lower.elevation) return [];
      // A door on a landing of a climb that passes a storey stands in that storey's walls (`on.from`).
      if (!blocked && !doors.has(next)) doors.set(next, passages(ordered, i));
      return [
        {
          s,
          lower,
          upper,
          // The storeys the climb passes, lowest first.
          passed: ordered.slice(i + 1, top ?? i + 1),
          doors: doors.get(next)?.get(s.id),
          path: stairPath(s, RADIUS),
          key: { id: s.id, from: lower.level, to: upper.level },
        },
      ];
    });
  });
  const floors = ordered.map((level, i) => {
    const above = ordered[i + 1];
    const own = above ? above.elevation - level.elevation : level.storeyHeight;
    const climbs = new Map(links.map((l) => [l.s, l.upper.elevation - l.lower.elevation] as const));
    const rise = (s: Stair): number => climbs.get(s) ?? own;
    const connected = links.filter((l) => l.lower === level || l.upper === level);
    const stairs = connected.map((l) => l.s);
    // The same id can arrive here and climb again. Only a declaration on this
    // side of this climb supplies its barriers, even when both turns overlap.
    const local = new Map(level.stairs.map((s) => [s.id, s.dir]));
    const extra = connected.flatMap(({ s, lower }) => {
      const dir = lower === level ? "up" : "down";
      return local.get(s.id) === dir ? [] : [s];
    });
    return { ...floorData(level, extra, height, rise, mesh), stairs, connected };
  });
  const byLevel = new Map(floors.map((floor) => [floor.level.level, floor]));

  function step(pose: WalkPose, x: number, z: number): WalkPose | undefined {
    const floor = byLevel.get(pose.level);
    if (!floor) return;
    const { yaw, pitch, stair } = pose;
    if (!stair) {
      const standing = floor.place(x, z, yaw, pitch);
      if (standing) return standing;
    }
    const p: Pt = [x * MM, z * MM];
    for (const { lower, upper, passed, path, key, doors } of floor.connected) {
      if (stair && (stair.from !== key.from || stair.id !== key.id)) continue;
      const upstairs = floor.level === upper;
      const d = path.entrance(p, upstairs);
      // The last radius of flat floor before a flight overlaps its collision box. Only
      // open this narrow approach, and still check the actual floor, walls and furniture.
      if (d !== undefined && d < 0) {
        if (floor.stands(p) && !floor.voidAt(p) && floor.clear(p))
          return { position: [x, floor.eye, z], yaw, pitch, level: pose.level };
        continue;
      }
      if (!stair && d === undefined) continue;
      const passage = stair && doors?.find((d) => d.admits(p));
      const t = passage ? passage.door.sill / (upper.elevation - lower.elevation) : path.progress(p);
      if (t === undefined) continue;
      const low = byLevel.get(lower.level)!;
      const high = byLevel.get(upper.level)!;
      const eye = low.eye + (high.eye - low.eye) * t;
      // The flight replaces floor support, never walls. A solid slab without a well must
      // still stop the visitor before the eye crosses it.
      // A partition or furniture below the head of a flight ends below the upper floor.
      if (passage) {
        // The walls the doorway is cut in: those of the storey it starts in, and of the one over it.
        const [under, over] = [byLevel.get(passage.base.level), byLevel.get(passage.over.level)];
        if (
          !under ||
          !over ||
          eye * MM >= lower.elevation + Math.min(passage.door.head, passage.door.on?.top ?? Infinity) ||
          !under.clear(p, passage.cut)
        )
          continue;
        if (eye >= slabBottom(passage.over, passage.base) / MM && !over.clear(p, passage.above, eye * MM)) continue;
      } else {
        // Through a storey the climb passes: its walls and furniture stop the visitor, and so does its floor
        // where no well is cut for the stair.
        const under = (k: number): Level => (k === 0 ? lower : (passed[k - 1] as Level));
        const stopped = passed.some((mid, k) => {
          const over = passed[k + 1] ?? upper;
          if (eye < slabBottom(mid, under(k)) / MM || eye >= slabBottom(over, mid) / MM) return false;
          const here = byLevel.get(mid.level);
          return !here?.clear(p) || (eye <= here.eye && here.floored(p) && !here.voidAt(p));
        });
        if (stopped) continue;
        const first = passed[0] ?? upper;
        if (eye <= first.elevation / MM && !low.clear(p)) continue;
        const last = passed[passed.length - 1] ?? lower;
        if (eye >= slabBottom(upper, last) / MM && (!high.clear(p) || (high.floored(p) && !high.voidAt(p)))) continue;
      }
      return { position: [x, eye, z], yaw, pitch, level: t < 0.5 ? key.from : key.to, stair: key };
    }
  }

  function move(pose: WalkPose, forward: number, right: number) {
    // Substeps shorter than the radius prevent tunnelling even at a low frame rate.
    // When a step hits a wall, try its components separately to slide alongside it.
    const n = Math.ceil(Math.hypot(forward, right) / (RADIUS / MM / 2));
    if (!Number.isSafeInteger(n) || !n) return pose;
    const { yaw } = pose;
    const dx = (forward * Math.sin(yaw) + right * Math.cos(yaw)) / n;
    const dz = (right * Math.sin(yaw) - forward * Math.cos(yaw)) / n;
    let current = pose;
    for (let i = 0; i < n; i++) {
      const [x, , z] = current.position;
      const next =
        step(current, x + dx, z + dz) ??
        (dx ? step(current, x + dx, z) : undefined) ??
        (dz ? step(current, x, z + dz) : undefined);
      if (!next) break;
      current = next;
    }
    return current;
  }
  return floors.map((floor) => {
    // The room picker can point the visitor at a staircase. Offer only approaches
    // from which a normal forward step really reaches the flight.
    const entrances = floor.connected.flatMap(({ path, upper, key }) => {
      const upstairs = floor.level === upper;
      for (const offset of [850, 600, 400, 200]) {
        const { x, z, yaw } = path.approach(upstairs, offset * MM);
        const pose = floor.place(x / MM, z / MM, yaw, upstairs ? -0.72 : -0.15);
        if (pose && move(pose, offset + 100, 0).stair === key) {
          const mm = ({ x, z }: { x: number; z: number }) => ({ x: x / MM, z: z / MM });
          return [
            {
              target: upstairs ? key.from : key.to,
              id: key.id,
              pose,
              label: mm(path.label(upstairs)),
              turns: path.turns.map(mm),
            },
          ];
        }
      }
      return [];
    });
    return {
      ...floor,
      entrances,
      move,
      guide({ position: [x, , z], yaw, stair }, ascending) {
        if (!stair) return;
        const link = floor.connected.find(({ key }) => key.id === stair.id && key.from === stair.from);
        return link?.path.guide([x * MM, z * MM], yaw, ascending);
      },
      resume: (pose) => step(pose, pose.position[0], pose.position[2]),
    };
  });
}

/** An isolated storey has no stair destination. */
export function walkFloor(level: Level): WalkFloor {
  return walkBuilding([level])[0]!;
}
